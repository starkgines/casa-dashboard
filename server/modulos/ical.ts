/**
 * Calendario de solo lectura por "dirección secreta" iCal (Google Calendar,
 * iCloud, Outlook…). No necesita Google Cloud ni vence.
 *
 * - La URL es secreta: se guarda en la base local (var/, fuera de git) y
 *   nunca se devuelve completa al navegador.
 * - Cada 5 minutos se descarga el .ics, se expanden las repeticiones dentro de
 *   [hoy-60, hoy+400] y se reflejan como eventos origen='ical'.
 */
import ICAL from 'ical.js';
import type { DB } from '../db.ts';
import { ahoraISO } from '../db.ts';
import { partesLocales, sumarDias, type Dia } from '../lib/fechas.ts';
import { ErrorCasa } from './tareas.ts';
import { aplicarExternos, type FilaExterna } from './eventos.ts';

let http: typeof fetch = fetch;
export function usarFetch(f: typeof fetch): void {
  http = f;
}

function leer(db: DB, clave: string): string | null {
  return db.query<{ valor: string }, [string]>('SELECT valor FROM ajustes WHERE clave = ?').get(clave)?.valor ?? null;
}
function guardar(db: DB, clave: string, valor: string | null): void {
  if (valor === null) db.query('DELETE FROM ajustes WHERE clave = ?').run(clave);
  else db.query('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(clave, valor);
}

export type EstadoIcal = {
  conectado: boolean;
  nombre: string | null;
  direccion: string | null; // enmascarada
  ultimaSincronizacion: string | null;
  error: string | null;
};

export function enmascarar(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}/…${u.pathname.slice(-12)}`;
  } catch {
    return '…';
  }
}

export function estado(db: DB): EstadoIcal {
  const url = leer(db, 'ical_url');
  return {
    conectado: !!url,
    nombre: leer(db, 'ical_nombre'),
    direccion: url ? enmascarar(url) : null,
    ultimaSincronizacion: leer(db, 'ical_sync'),
    error: leer(db, 'ical_error'),
  };
}

export function activo(db: DB): boolean {
  return !!leer(db, 'ical_url');
}

export function normalizarUrl(entrada: string): string {
  const t = entrada.trim().replace(/^webcals?:\/\//i, 'https://');
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    throw new ErrorCasa('Eso no parece una dirección. Copiá la “Dirección secreta en formato iCal” completa.');
  }
  if (u.protocol !== 'https:') throw new ErrorCasa('La dirección tiene que empezar con https://');
  return u.toString();
}

// ── parseo y expansión ──────────────────────────────────────────────────────

const MAX_OCURRENCIAS = 2000;

function tipoPorTitulo(t: string): 'evento' | 'cumple' | 'viaje' {
  if (/\b(cumple|cumpleaños|birthday)\b/i.test(t)) return 'cumple';
  if (/\b(viaje|vacaciones)\b/i.test(t)) return 'viaje';
  return 'evento';
}

function aFila(uid: string, titulo: string, ini: ICAL.Time, fin: ICAL.Time | null): FilaExterna {
  let dia: Dia, dia_fin: Dia | null = null, hora: string | null = null, hora_fin: string | null = null;
  if (ini.isDate) {
    dia = ini.toString().slice(0, 10);
    const f = fin ? sumarDias(fin.toString().slice(0, 10), -1) : dia; // DTEND de día completo es exclusivo
    dia_fin = f > dia ? f : null;
  } else {
    const a = partesLocales(ini.toJSDate().toISOString());
    dia = a.dia;
    hora = a.hora;
    if (fin) {
      const b = partesLocales(fin.toJSDate().toISOString());
      hora_fin = b.hora;
      if (b.dia > dia && !(b.hora === '00:00' && sumarDias(dia, 1) === b.dia)) dia_fin = b.dia;
    }
  }
  const tipo = tipoPorTitulo(titulo);
  return { titulo, dia, dia_fin, hora, hora_fin, quien: 'todos', tipo, cuenta_regresiva: tipo !== 'evento', origen_id: `${uid}@${dia}${hora ?? ''}`, serie_id: null };
}

/** Convierte el texto .ics en filas dentro de [desde, hasta]. */
export function leerIcs(texto: string, desde: Dia, hasta: Dia): { nombre: string | null; filas: FilaExterna[] } {
  let raiz: ICAL.Component;
  try {
    raiz = new ICAL.Component(ICAL.parse(texto));
  } catch {
    throw new ErrorCasa('El archivo del calendario no se pudo leer (¿es una dirección .ics?)');
  }
  for (const tz of raiz.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);
  const nombre = (raiz.getFirstPropertyValue('x-wr-calname') as string | null) ?? null;

  const vevents = raiz.getAllSubcomponents('vevent');
  const excepciones = new Map<string, ICAL.Event[]>();
  const maestros: ICAL.Event[] = [];
  for (const v of vevents) {
    const ev = new ICAL.Event(v);
    if (ev.isRecurrenceException()) {
      const l = excepciones.get(ev.uid) ?? [];
      l.push(ev);
      excepciones.set(ev.uid, l);
    } else maestros.push(ev);
  }

  const limiteIni = ICAL.Time.fromDateString(desde);
  const limiteFin = ICAL.Time.fromDateString(sumarDias(hasta, 1));
  const filas: FilaExterna[] = [];

  for (const ev of maestros) {
    if (v_cancelado(ev)) continue;
    const titulo = (ev.summary ?? '').trim() || '(sin título)';
    for (const ex of excepciones.get(ev.uid) ?? []) ev.relateException(ex);
    if (!ev.isRecurring()) {
      if (ev.startDate.compare(limiteFin) < 0 && (ev.endDate ?? ev.startDate).compare(limiteIni) >= 0) {
        filas.push(aFila(ev.uid, titulo, ev.startDate, ev.endDate));
      }
      continue;
    }
    const it = ev.iterator();
    let n = 0;
    for (let t = it.next(); t && n < MAX_OCURRENCIAS; t = it.next(), n++) {
      if (t.compare(limiteFin) >= 0) break;
      const det = ev.getOccurrenceDetails(t);
      if (det.endDate.compare(limiteIni) < 0) continue;
      if (v_cancelado(det.item)) continue;
      const tit = (det.item.summary ?? '').trim() || titulo;
      filas.push(aFila(ev.uid, tit, det.startDate, det.endDate));
    }
  }
  // Ids únicos (dos ocurrencias el mismo día y hora se consideran una).
  const vistos = new Set<string>();
  return { nombre, filas: filas.filter((f) => (vistos.has(f.origen_id) ? false : (vistos.add(f.origen_id), true))) };
}

function v_cancelado(ev: ICAL.Event): boolean {
  return String(ev.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';
}

// ── sincronización ──────────────────────────────────────────────────────────

async function descargar(url: string): Promise<string> {
  const r = await http(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'text/calendar' } });
  if (r.status === 404 || r.status === 403) {
    throw new ErrorCasa(/\/public\/basic\.ics/.test(url)
      ? 'No se pudo leer: esa es la dirección pública y el calendario es privado. Usá la “Dirección secreta en formato iCal”.'
      : 'La dirección del calendario no es válida o ya no existe (¿la restablecieron en Google?)');
  }
  if (!r.ok) throw new ErrorCasa(`El calendario respondió ${r.status}`);
  const texto = await r.text();
  if (texto.length > 15_000_000) throw new ErrorCasa('El calendario es demasiado grande');
  if (!texto.includes('BEGIN:VCALENDAR')) throw new ErrorCasa('La dirección no devolvió un calendario .ics');
  return texto;
}

let enCurso: Promise<number> | null = null;

export function sincronizar(db: DB, hoyDia: Dia): Promise<number> {
  const url = leer(db, 'ical_url');
  if (!url) return Promise.resolve(0);
  enCurso ??= (async () => {
    try {
      const { nombre, filas } = leerIcs(await descargar(url), sumarDias(hoyDia, -60), sumarDias(hoyDia, 400));
      aplicarExternos(db, 'ical', filas);
      if (nombre) guardar(db, 'ical_nombre', nombre);
      guardar(db, 'ical_sync', ahoraISO());
      guardar(db, 'ical_error', null);
      return filas.length;
    } catch (e) {
      guardar(db, 'ical_error', (e as Error).message);
      throw e;
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** Guarda la dirección solo si se puede descargar y leer. */
export async function conectar(db: DB, entrada: string, hoyDia: Dia): Promise<{ nombre: string | null; eventos: number }> {
  const url = normalizarUrl(entrada);
  const { nombre, filas } = leerIcs(await descargar(url), sumarDias(hoyDia, -60), sumarDias(hoyDia, 400));
  guardar(db, 'ical_url', url);
  guardar(db, 'ical_nombre', nombre);
  aplicarExternos(db, 'ical', filas);
  guardar(db, 'ical_sync', ahoraISO());
  guardar(db, 'ical_error', null);
  return { nombre, eventos: filas.length };
}

export function desconectar(db: DB): void {
  for (const k of ['ical_url', 'ical_nombre', 'ical_sync', 'ical_error']) guardar(db, k, null);
  db.query(`DELETE FROM eventos WHERE origen = 'ical'`).run();
}
