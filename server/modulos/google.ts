/**
 * Sincronización con Google Calendar (OAuth para app de escritorio + PKCE).
 *
 * - Lee una ventana [hoy-60, hoy+400] del calendario elegido cada 5 minutos y
 *   la refleja en la tabla eventos (origen='google').
 * - Lo que se crea/edita/borra desde el dashboard va primero a Google y luego
 *   se guarda localmente con lo que Google devuelve.
 * - Quién/tipo/cuenta regresiva viajan en extendedProperties.private.
 *
 * Secretos: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET en .env; el refresh token
 * vive en la base local (var/, fuera de git).
 */
import { type DB, nuevoId, ahoraISO } from '../db.ts';
import { ZONA, partesLocales, sumarDias, type Dia } from '../lib/fechas.ts';
import { ErrorCasa } from './tareas.ts';
import type { EventoValido } from './eventos.ts';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOCAR = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
const ALCANCES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
].join(' ');

let http: typeof fetch = fetch;
/** Para pruebas: reemplaza fetch. */
export function usarFetch(f: typeof fetch): void {
  http = f;
}

export function credenciales(): { id: string; secreto: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secreto = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secreto ? { id, secreto } : null;
}

export function redireccion(): string {
  return `http://127.0.0.1:${Number(process.env.CASA_PUERTO || 7790)}/api/google/volver`;
}

// ── ajustes ─────────────────────────────────────────────────────────────────

function leer(db: DB, clave: string): string | null {
  return db.query<{ valor: string }, [string]>('SELECT valor FROM ajustes WHERE clave = ?').get(clave)?.valor ?? null;
}
function guardar(db: DB, clave: string, valor: string | null): void {
  if (valor === null) db.query('DELETE FROM ajustes WHERE clave = ?').run(clave);
  else db.query('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(clave, valor);
}

export type EstadoGoogle = {
  configurado: boolean;
  conectado: boolean;
  cuenta: string | null;
  calendario: { id: string; nombre: string } | null;
  ultimaSincronizacion: string | null;
  error: string | null;
};

export function estado(db: DB): EstadoGoogle {
  const cal = leer(db, 'google_calendario');
  return {
    configurado: !!credenciales(),
    conectado: !!leer(db, 'google_refresh'),
    cuenta: leer(db, 'google_cuenta'),
    calendario: cal ? (JSON.parse(cal) as { id: string; nombre: string }) : null,
    ultimaSincronizacion: leer(db, 'google_sync'),
    error: leer(db, 'google_error'),
  };
}

/** Listo para leer/escribir: conectado y con calendario elegido. */
export function activo(db: DB): boolean {
  return !!credenciales() && !!leer(db, 'google_refresh') && !!leer(db, 'google_calendario');
}

// ── OAuth ───────────────────────────────────────────────────────────────────

const pendientes = new Map<string, { verificador: string; vence: number }>();

function base64url(b: ArrayBuffer | Uint8Array): string {
  return Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');
}

export async function urlAutorizacion(): Promise<string> {
  const c = credenciales();
  if (!c) throw new ErrorCasa('Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env');
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const desafio = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)));
  const estadoId = base64url(crypto.getRandomValues(new Uint8Array(16)));
  for (const [k, v] of pendientes) if (v.vence < Date.now()) pendientes.delete(k);
  pendientes.set(estadoId, { verificador, vence: Date.now() + 15 * 60_000 });
  const u = new URL(AUTH);
  u.search = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redireccion(),
    response_type: 'code',
    scope: ALCANCES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: estadoId,
    code_challenge: desafio,
    code_challenge_method: 'S256',
  }).toString();
  return u.toString();
}

/** Acepta la URL completa a la que volvió Google (o solo los parámetros). */
export async function completarAutorizacion(db: DB, urlVuelta: string): Promise<void> {
  const c = credenciales();
  if (!c) throw new ErrorCasa('Faltan credenciales de Google');
  let params: URLSearchParams;
  try {
    params = new URL(urlVuelta.trim()).searchParams;
  } catch {
    params = new URLSearchParams(urlVuelta.trim().replace(/^\?/, ''));
  }
  if (params.get('error')) throw new ErrorCasa(`Google respondió: ${params.get('error')}`);
  const code = params.get('code');
  const st = params.get('state');
  const p = st ? pendientes.get(st) : undefined;
  if (!code || !st || !p || p.vence < Date.now()) throw new ErrorCasa('El enlace no es válido o venció. Volvé a tocar “Conectar”.');
  pendientes.delete(st);
  const r = await http(TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: c.id, client_secret: c.secreto, redirect_uri: redireccion(), grant_type: 'authorization_code', code_verifier: p.verificador,
    }),
  });
  const j = (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.refresh_token || !j.access_token) {
    throw new ErrorCasa(`No se pudo conectar: ${j.error_description || j.error || 'Google no devolvió un refresh token'}`);
  }
  guardar(db, 'google_refresh', j.refresh_token);
  cacheToken = { valor: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 - 60_000 };
  guardar(db, 'google_error', null);
  // Nombre de la cuenta = id del calendario principal (su email).
  try {
    const prim = await pedir<{ id: string }>(db, 'GET', '/calendars/primary');
    guardar(db, 'google_cuenta', prim.id);
  } catch {
    /* no crítico */
  }
}

let cacheToken: { valor: string; vence: number } | null = null;

async function tokenAcceso(db: DB): Promise<string> {
  if (cacheToken && cacheToken.vence > Date.now()) return cacheToken.valor;
  const c = credenciales();
  const refresh = leer(db, 'google_refresh');
  if (!c || !refresh) throw new ErrorCasa('Google Calendar no está conectado', 409);
  const r = await http(TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secreto, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const j = (await r.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    if (j.error === 'invalid_grant') {
      // Revocado o vencido (p. ej. app en modo "Testing": 7 días). Hay que reconectar.
      guardar(db, 'google_refresh', null);
      guardar(db, 'google_error', 'Google pidió volver a conectar la cuenta (permiso vencido o revocado).');
    }
    throw new ErrorCasa(`Google: ${j.error ?? r.status}`, 502);
  }
  cacheToken = { valor: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 - 60_000 };
  return cacheToken.valor;
}

async function pedir<T>(db: DB, metodo: string, camino: string, cuerpo?: unknown, query?: Record<string, string>): Promise<T> {
  const u = new URL(API + camino);
  if (query) u.search = new URLSearchParams(query).toString();
  const r = await http(u, {
    method: metodo,
    headers: { authorization: `Bearer ${await tokenAcceso(db)}`, ...(cuerpo ? { 'content-type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (r.status === 204 || r.status === 410) return {} as T;
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) throw new ErrorCasa(`Google Calendar: ${j.error?.message ?? r.status}`, r.status === 404 ? 404 : 502);
  return j;
}

export async function desconectar(db: DB): Promise<void> {
  const refresh = leer(db, 'google_refresh');
  if (refresh) {
    await http(REVOCAR, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh }),
    }).catch(() => {});
  }
  cacheToken = null;
  for (const k of ['google_refresh', 'google_cuenta', 'google_calendario', 'google_sync', 'google_error']) guardar(db, k, null);
  db.query(`DELETE FROM eventos WHERE origen = 'google'`).run();
}

// ── calendarios ─────────────────────────────────────────────────────────────

export async function listarCalendarios(db: DB) {
  const j = await pedir<{ items?: { id: string; summary: string; primary?: boolean; accessRole: string; backgroundColor?: string }[] }>(
    db, 'GET', '/users/me/calendarList', undefined, { minAccessRole: 'writer' },
  );
  return (j.items ?? []).map((c) => ({ id: c.id, nombre: c.summary, principal: !!c.primary, color: c.backgroundColor ?? null }));
}

export async function elegirCalendario(db: DB, id: string, nombre: string, hoyDia: Dia): Promise<number> {
  if (!id) throw new ErrorCasa('Elegí un calendario');
  const actual = estado(db).calendario;
  if (actual?.id !== id) db.query(`DELETE FROM eventos WHERE origen = 'google'`).run();
  guardar(db, 'google_calendario', JSON.stringify({ id, nombre }));
  return sincronizar(db, hoyDia);
}

// ── mapeo Google ⇄ dashboard ────────────────────────────────────────────────

export type EventoGoogle = {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  recurringEventId?: string;
  extendedProperties?: { private?: Record<string, string> };
};

type FilaGoogle = {
  titulo: string; dia: Dia; dia_fin: Dia | null; hora: string | null; hora_fin: string | null;
  quien: string; tipo: 'evento' | 'cumple' | 'viaje'; cuenta_regresiva: boolean; origen_id: string; serie_id: string | null;
};

export function desdeGoogle(e: EventoGoogle, personas: Set<string>): FilaGoogle | null {
  if (e.status === 'cancelled' || !e.start) return null;
  const priv = e.extendedProperties?.private ?? {};
  const titulo = (e.summary ?? '').trim() || '(sin título)';
  let dia: Dia, dia_fin: Dia | null = null, hora: string | null = null, hora_fin: string | null = null;
  if (e.start.date) {
    dia = e.start.date;
    // En Google el fin de un evento de día completo es exclusivo.
    const fin = e.end?.date ? sumarDias(e.end.date, -1) : dia;
    dia_fin = fin > dia ? fin : null;
  } else if (e.start.dateTime) {
    const ini = partesLocales(e.start.dateTime);
    dia = ini.dia;
    hora = ini.hora;
    if (e.end?.dateTime) {
      const fin = partesLocales(e.end.dateTime);
      hora_fin = fin.hora;
      if (fin.dia > dia && !(fin.hora === '00:00' && sumarDias(dia, 1) === fin.dia)) dia_fin = fin.dia;
    }
  } else return null;
  const tipoPriv = priv.casaTipo;
  const tipo = tipoPriv === 'cumple' || tipoPriv === 'viaje' || tipoPriv === 'evento' ? tipoPriv : /\bcumple|cumpleaños\b/i.test(titulo) ? 'cumple' : 'evento';
  const quien = priv.casaQuien && personas.has(priv.casaQuien) ? priv.casaQuien : 'todos';
  const cuenta_regresiva = priv.casaCuenta ? priv.casaCuenta === '1' : tipo === 'cumple';
  return { titulo, dia, dia_fin, hora, hora_fin, quien, tipo, cuenta_regresiva, origen_id: e.id, serie_id: e.recurringEventId ?? null };
}

export function haciaGoogle(v: EventoValido): Record<string, unknown> {
  const privado = { casaQuien: v.quien, casaTipo: v.tipo, casaCuenta: v.cuenta_regresiva ? '1' : '0' };
  const base: Record<string, unknown> = { summary: v.titulo, extendedProperties: { private: privado } };
  if (!v.hora) {
    base.start = { date: v.dia };
    base.end = { date: sumarDias(v.dia_fin ?? v.dia, 1) };
  } else {
    const diaFin = v.dia_fin ?? v.dia;
    let fin = v.hora_fin;
    let diaDeFin = diaFin;
    if (!fin) {
      const [h, m] = v.hora.split(':').map(Number) as [number, number];
      if (h === 23) {
        fin = `00:${String(m).padStart(2, '0')}`;
        diaDeFin = sumarDias(diaFin, 1);
      } else fin = `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    base.start = { dateTime: `${v.dia}T${v.hora}:00`, timeZone: ZONA };
    base.end = { dateTime: `${diaDeFin}T${fin}:00`, timeZone: ZONA };
  }
  if (v.anual) base.recurrence = ['RRULE:FREQ=YEARLY'];
  return base;
}

// ── sincronización ──────────────────────────────────────────────────────────

let sincronizando: Promise<number> | null = null;

/** Trae la ventana del calendario y la refleja localmente. Devuelve cuántos eventos quedaron. */
export function sincronizar(db: DB, hoyDia: Dia): Promise<number> {
  if (!activo(db)) return Promise.resolve(0);
  sincronizando ??= (async () => {
    try {
      const cal = estado(db).calendario!;
      const items: EventoGoogle[] = [];
      let pagina: string | undefined;
      do {
        const j = await pedir<{ items?: EventoGoogle[]; nextPageToken?: string }>(
          db, 'GET', `/calendars/${encodeURIComponent(cal.id)}/events`, undefined, {
            singleEvents: 'true',
            orderBy: 'startTime',
            maxResults: '250',
            timeMin: `${sumarDias(hoyDia, -60)}T00:00:00Z`,
            timeMax: `${sumarDias(hoyDia, 400)}T00:00:00Z`,
            ...(pagina ? { pageToken: pagina } : {}),
          },
        );
        items.push(...(j.items ?? []));
        pagina = j.nextPageToken;
      } while (pagina && items.length < 5000);
      const personas = new Set(db.query<{ id: string }, []>('SELECT id FROM personas').all().map((p) => p.id));
      const filas = items.map((e) => desdeGoogle(e, personas)).filter((f): f is FilaGoogle => !!f);
      aplicar(db, filas);
      guardar(db, 'google_sync', ahoraISO());
      guardar(db, 'google_error', null);
      return filas.length;
    } catch (e) {
      const ya = leer(db, 'google_error');
      if (!ya) guardar(db, 'google_error', (e as Error).message);
      throw e;
    } finally {
      sincronizando = null;
    }
  })();
  return sincronizando;
}

export function aplicar(db: DB, filas: FilaGoogle[]): void {
  db.transaction(() => {
    const vistos = new Set<string>();
    const up = db.query(
      `INSERT INTO eventos (id, titulo, dia, dia_fin, hora, hora_fin, quien, tipo, anual, cuenta_regresiva, origen, origen_id, serie_id, creado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'google', ?, ?, ?)
       ON CONFLICT(origen, origen_id) WHERE origen_id IS NOT NULL DO UPDATE SET
         titulo = excluded.titulo, dia = excluded.dia, dia_fin = excluded.dia_fin, hora = excluded.hora, hora_fin = excluded.hora_fin,
         quien = excluded.quien, tipo = excluded.tipo, cuenta_regresiva = excluded.cuenta_regresiva, serie_id = excluded.serie_id`,
    );
    for (const f of filas) {
      vistos.add(f.origen_id);
      up.run(nuevoId('evento'), f.titulo, f.dia, f.dia_fin, f.hora, f.hora_fin, f.quien, f.tipo, f.cuenta_regresiva ? 1 : 0, f.origen_id, f.serie_id, ahoraISO());
    }
    const existentes = db.query<{ origen_id: string }, []>(`SELECT origen_id FROM eventos WHERE origen = 'google'`).all();
    const borrar = db.query(`DELETE FROM eventos WHERE origen = 'google' AND origen_id = ?`);
    for (const { origen_id } of existentes) if (!vistos.has(origen_id)) borrar.run(origen_id);
  })();
}

// ── escritura ───────────────────────────────────────────────────────────────

function calId(db: DB): string {
  const c = estado(db).calendario;
  if (!c) throw new ErrorCasa('Elegí un calendario de Google en Ajustes', 409);
  return encodeURIComponent(c.id);
}

export async function crearEnGoogle(db: DB, v: EventoValido, hoyDia: Dia): Promise<void> {
  await pedir(db, 'POST', `/calendars/${calId(db)}/events`, haciaGoogle(v));
  await sincronizar(db, hoyDia);
}

export async function editarEnGoogle(db: DB, origenId: string, serieId: string | null, v: EventoValido, hoyDia: Dia): Promise<void> {
  const cuerpo = haciaGoogle(v);
  if (serieId) {
    // Instancia de una serie: se edita la serie, pero sin mover su fecha (eso se hace en Google).
    delete cuerpo.start;
    delete cuerpo.end;
    delete cuerpo.recurrence;
    await pedir(db, 'PATCH', `/calendars/${calId(db)}/events/${encodeURIComponent(serieId)}`, cuerpo);
  } else {
    if (!v.anual) cuerpo.recurrence = null;
    await pedir(db, 'PATCH', `/calendars/${calId(db)}/events/${encodeURIComponent(origenId)}`, cuerpo);
  }
  await sincronizar(db, hoyDia);
}

export async function borrarEnGoogle(db: DB, origenId: string, serieId: string | null, hoyDia: Dia): Promise<void> {
  await pedir(db, 'DELETE', `/calendars/${calId(db)}/events/${encodeURIComponent(serieId ?? origenId)}`);
  await sincronizar(db, hoyDia);
}
