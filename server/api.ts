import type { DB } from './db.ts';
import { leerFamilia } from './config.ts';
import { hoy, horaLocal, lunesDe, sumarDias, esDia, type Dia } from './lib/fechas.ts';
import {
  ErrorCasa, tareasDelDia, listarTareas, crearTarea, editarTarea, archivarTarea, marcar, desmarcar,
  saldo, reservado, movimientos, pedirCanje, decidirCanje, racha, type NuevaTarea,
} from './modulos/tareas.ts';
import {
  eventosEntre, cuentasRegresivas, validarEvento, crearEventoLocal, editarEventoLocal, borrarEventoLocal, obtenerEvento, type NuevoEvento,
} from './modulos/eventos.ts';
import * as google from './modulos/google.ts';
import * as ical from './modulos/ical.ts';
import { obtenerClima } from './modulos/clima.ts';
import {
  listarCompras, agregarCompra, marcarCompra, borrarCompra, cenasEntre, guardarCena, ultimaNota, dejarNota, SECCIONES,
  platosRecientes, ingredientesALista, limpiarComprados,
} from './modulos/casa.ts';

type Ctx = { req: Request; url: URL; params: Record<string, string>; db: DB; cuerpo: () => Promise<Record<string, unknown>> };
type Manejador = (c: Ctx) => unknown | Promise<unknown>;
type Ruta = { metodo: string; patron: RegExp; claves: string[]; fn: Manejador };

const rutas: Ruta[] = [];
function ruta(metodo: string, camino: string, fn: Manejador) {
  const claves: string[] = [];
  const patron = new RegExp('^' + camino.replace(/:(\w+)/g, (_, k) => (claves.push(k), '([^/]+)')) + '$');
  rutas.push({ metodo, patron, claves, fn });
}

const diaDe = (url: URL, clave = 'dia'): Dia => {
  const v = url.searchParams.get(clave);
  if (v === null) return hoy();
  if (!esDia(v)) throw new ErrorCasa(`'${clave}' debe ser AAAA-MM-DD`);
  return v;
};

function personas(db: DB) {
  return db
    .query<{ id: string; nombre: string; color: string; nacimiento: string | null; rol: string }, []>(
      'SELECT id, nombre, color, nacimiento, rol FROM personas ORDER BY orden, nombre',
    )
    .all();
}

// ── Inicio (pantalla principal) ─────────────────────────────────────────────

ruta('GET', '/api/inicio', ({ db, url }) => {
  const dia = diaDe(url);
  const fam = leerFamilia();
  const desde = lunesDe(diaDe(url, 'semana'));
  const hasta = sumarDias(desde, 6);
  return {
    casa: fam.casa,
    moneda: fam.moneda,
    diario: fam.diario,
    hoy: dia,
    hora: horaLocal(),
    personas: personas(db).map((p) => ({ ...p, saldo: saldo(db, p.id), racha: racha(db, p.id, dia) })),
    semana: { desde, hasta, eventos: eventosEntre(db, desde, hasta) },
    tareas: tareasDelDia(db, dia),
    cenas: cenasEntre(db, dia, sumarDias(dia, 1)),
    nota: ultimaNota(db),
    cuentas: cuentasRegresivas(db, dia),
    musica: fam.musica,
  };
});

ruta('GET', '/api/clima', async () => ({ clima: await obtenerClima() }));
ruta('GET', '/api/casa', () => {
  const fam = leerFamilia();
  return { casa: fam.casa, moneda: fam.moneda, diario: fam.diario };
});

// ── Calendario ──────────────────────────────────────────────────────────────

ruta('GET', '/api/eventos', ({ db, url }) => {
  const desde = diaDe(url, 'desde');
  const hasta = url.searchParams.get('hasta') ? diaDe(url, 'hasta') : sumarDias(desde, 41);
  return { eventos: eventosEntre(db, desde, hasta) };
});
ruta('POST', '/api/eventos', async ({ db, cuerpo }) => {
  const v = validarEvento(db, (await cuerpo()) as NuevoEvento);
  if (google.activo(db)) {
    await google.crearEnGoogle(db, v, hoy());
    return { ok: true, google: true };
  }
  return { id: crearEventoLocal(db, v), google: false };
});
ruta('PUT', '/api/eventos/:id', async ({ db, params, cuerpo }) => {
  const ev = obtenerEvento(db, params.id!);
  if (!ev) throw new ErrorCasa('El evento no existe', 404);
  const v = validarEvento(db, (await cuerpo()) as NuevoEvento);
  if (ev.origen === 'google') {
    if (!google.activo(db)) throw new ErrorCasa('Google Calendar no está conectado', 409);
    if (ev.serie_id && (v.dia !== ev.dia || v.hora !== ev.hora || v.hora_fin !== ev.hora_fin || v.dia_fin !== ev.dia_fin)) {
      throw new ErrorCasa('Es un evento que se repite: cambiá la fecha u hora desde Google Calendar');
    }
    await google.editarEnGoogle(db, ev.origen_id!, ev.serie_id, v, hoy());
  } else if (ev.origen === 'ical') {
    throw new ErrorCasa('Este evento viene de Google Calendar: se cambia desde Google Calendar', 409);
  } else editarEventoLocal(db, ev.id, v);
  return { ok: true };
});
ruta('DELETE', '/api/eventos/:id', async ({ db, params }) => {
  const ev = obtenerEvento(db, params.id!);
  if (!ev) throw new ErrorCasa('El evento no existe', 404);
  if (ev.origen === 'google') {
    if (!google.activo(db)) throw new ErrorCasa('Google Calendar no está conectado', 409);
    await google.borrarEnGoogle(db, ev.origen_id!, ev.serie_id, hoy());
  } else if (ev.origen === 'ical') {
    throw new ErrorCasa('Este evento viene de Google Calendar: se borra desde Google Calendar', 409);
  } else borrarEventoLocal(db, ev.id);
  return { ok: true };
});

// ── Google Calendar ─────────────────────────────────────────────────────────

ruta('GET', '/api/google', ({ db }) => ({ ...google.estado(db), redireccion: google.redireccion() }));
ruta('POST', '/api/google/conectar', async () => ({ url: await google.urlAutorizacion() }));
ruta('POST', '/api/google/codigo', async ({ db, cuerpo }) => {
  await google.completarAutorizacion(db, String((await cuerpo()).url ?? ''));
  return { ok: true };
});
ruta('GET', '/api/google/calendarios', async ({ db }) => ({ calendarios: await google.listarCalendarios(db) }));
ruta('POST', '/api/google/calendario', async ({ db, cuerpo }) => {
  const b = await cuerpo();
  return { eventos: await google.elegirCalendario(db, String(b.id ?? ''), String(b.nombre ?? ''), hoy()) };
});
ruta('POST', '/api/google/sincronizar', async ({ db }) => ({ eventos: await google.sincronizar(db, hoy()) }));
ruta('POST', '/api/google/desconectar', async ({ db }) => (await google.desconectar(db), { ok: true }));

// ── Calendario por dirección iCal (solo lectura) ────────────────────────────

ruta('GET', '/api/ical', ({ db }) => ical.estado(db));
ruta('POST', '/api/ical', async ({ db, cuerpo }) => ical.conectar(db, String((await cuerpo()).url ?? ''), hoy()));
ruta('POST', '/api/ical/sincronizar', async ({ db }) => ({ eventos: await ical.sincronizar(db, hoy()) }));
ruta('POST', '/api/ical/desconectar', ({ db }) => (ical.desconectar(db), { ok: true }));

// ── Tareas ──────────────────────────────────────────────────────────────────

ruta('GET', '/api/tareas', ({ db }) => ({ tareas: listarTareas(db) }));
ruta('GET', '/api/tareas/dia', ({ db, url }) => {
  const dia = diaDe(url);
  return {
    dia,
    tareas: tareasDelDia(db, dia),
    personas: personas(db).map((p) => ({ ...p, saldo: saldo(db, p.id), racha: racha(db, p.id, dia) })),
    semana: Array.from({ length: 7 }, (_, i) => {
      const d = sumarDias(lunesDe(dia), i);
      const ts = d <= dia ? tareasDelDia(db, d) : [];
      return { dia: d, total: ts.length, hechas: ts.filter((t) => t.hecha).length };
    }),
  };
});
ruta('POST', '/api/tareas', async ({ db, cuerpo }) => ({ tarea: crearTarea(db, (await cuerpo()) as NuevaTarea, hoy()) }));
ruta('PUT', '/api/tareas/:id', async ({ db, params, cuerpo }) => ({ tarea: editarTarea(db, params.id!, (await cuerpo()) as NuevaTarea, hoy()) }));
ruta('DELETE', '/api/tareas/:id', ({ db, params }) => (archivarTarea(db, params.id!, hoy()), { ok: true }));
ruta('POST', '/api/tareas/:id/hecha', async ({ db, params, cuerpo }) => {
  const b = await cuerpo();
  marcar(db, params.id!, String(b.dia ?? hoy()), String(b.persona ?? ''));
  return { ok: true };
});
ruta('DELETE', '/api/tareas/:id/hecha', ({ db, params, url }) => (desmarcar(db, params.id!, diaDe(url)), { ok: true }));

// ── Premios ─────────────────────────────────────────────────────────────────

ruta('GET', '/api/premios', ({ db }) => ({
  premios: db.query('SELECT id, nombre, icono, costo FROM premios WHERE archivado IS NULL ORDER BY orden, costo').all(),
  pendientes: db
    .query(
      `SELECT c.id, c.persona, c.pedido, p.nombre, p.icono, p.costo FROM canjes c JOIN premios p ON p.id = c.premio_id
       WHERE c.estado = 'pendiente' ORDER BY c.pedido`,
    )
    .all(),
  personas: personas(db).map((p) => ({
    ...p, saldo: saldo(db, p.id), reservado: reservado(db, p.id), movimientos: movimientos(db, p.id, 12),
  })),
}));
ruta('POST', '/api/premios', async ({ db, cuerpo }) => {
  const b = await cuerpo();
  const nombre = String(b.nombre ?? '').trim();
  const costo = Math.trunc(Number(b.costo));
  if (!nombre) throw new ErrorCasa('El premio necesita un nombre');
  if (!(costo > 0 && costo <= 1000)) throw new ErrorCasa('Costo entre 1 y 1000');
  const id = `premio_${crypto.randomUUID().slice(0, 8)}`;
  db.query('INSERT INTO premios (id, nombre, icono, costo, orden) VALUES (?, ?, ?, ?, 99)').run(id, nombre, String(b.icono || '🎁'), costo);
  return { id };
});
ruta('DELETE', '/api/premios/:id', ({ db, params }) => {
  db.query('UPDATE premios SET archivado = ? WHERE id = ?').run(new Date().toISOString(), params.id!);
  return { ok: true };
});
ruta('POST', '/api/premios/:id/canje', async ({ db, params, cuerpo }) => ({ id: pedirCanje(db, params.id!, String((await cuerpo()).persona ?? '')) }));
ruta('POST', '/api/canjes/:id', async ({ db, params, cuerpo }) => {
  const b = await cuerpo();
  decidirCanje(db, params.id!, String(b.por ?? ''), b.aprobar === true);
  return { ok: true };
});

// ── Compras, cena y notas ───────────────────────────────────────────────────

ruta('GET', '/api/compras', ({ db }) => ({ compras: listarCompras(db), secciones: SECCIONES }));
ruta('POST', '/api/compras', async ({ db, cuerpo }) => {
  const b = await cuerpo();
  return { id: agregarCompra(db, String(b.nombre ?? ''), String(b.cantidad ?? ''), b.seccion ? String(b.seccion) : undefined) };
});
ruta('PATCH', '/api/compras/:id', async ({ db, params, cuerpo }) => (marcarCompra(db, params.id!, (await cuerpo()).comprado === true), { ok: true }));
ruta('DELETE', '/api/compras/:id', ({ db, params }) => (borrarCompra(db, params.id!), { ok: true }));

ruta('GET', '/api/cenas', ({ db, url }) => {
  const desde = diaDe(url, 'desde');
  return { cenas: cenasEntre(db, desde, url.searchParams.get('hasta') ? diaDe(url, 'hasta') : sumarDias(desde, 6)) };
});
ruta('PUT', '/api/cenas/:dia', async ({ db, params, cuerpo }) => {
  const b = await cuerpo();
  guardarCena(db, params.dia!, String(b.plato ?? ''), b.cocina ? String(b.cocina) : null, b.ingredientes);
  return { ok: true };
});
ruta('GET', '/api/cenas/recientes', ({ db }) => ({ platos: platosRecientes(db) }));
ruta('POST', '/api/cenas/:dia/a-la-lista', ({ db, params }) => ({ agregados: ingredientesALista(db, params.dia!) }));
ruta('POST', '/api/compras/limpiar', ({ db }) => ({ borrados: limpiarComprados(db) }));
ruta('POST', '/api/notas', async ({ db, cuerpo }) => {
  const b = await cuerpo();
  return { id: dejarNota(db, String(b.texto ?? ''), b.autor ? String(b.autor) : null) };
});

// ── Despacho ────────────────────────────────────────────────────────────────

export async function atenderApi(req: Request, db: DB): Promise<Response> {
  const url = new URL(req.url);
  const candidatas = rutas.filter((r) => r.patron.test(url.pathname));
  const r = candidatas.find((c) => c.metodo === req.method);
  if (!r) return Response.json({ error: candidatas.length ? 'Método no permitido' : 'No encontrado' }, { status: candidatas.length ? 405 : 404 });
  if (req.method !== 'GET' && req.method !== 'DELETE' && !req.headers.get('content-type')?.includes('application/json')) {
    return Response.json({ error: 'Se espera JSON' }, { status: 415 });
  }
  const m = url.pathname.match(r.patron)!;
  const params = Object.fromEntries(r.claves.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
  const cuerpo = async () => {
    const t = await req.text();
    if (t.length > 64_000) throw new ErrorCasa('Cuerpo demasiado grande', 413);
    try {
      const j = t ? JSON.parse(t) : {};
      if (typeof j !== 'object' || j === null || Array.isArray(j)) throw new Error();
      return j as Record<string, unknown>;
    } catch {
      throw new ErrorCasa('JSON inválido');
    }
  };
  try {
    const res = await r.fn({ req, url, params, db, cuerpo });
    return Response.json(res, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    if (e instanceof ErrorCasa) return Response.json({ error: e.message }, { status: e.estado });
    console.error(e);
    return Response.json({ error: 'Error interno' }, { status: 500 });
  }
}
