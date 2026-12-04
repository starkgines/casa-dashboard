import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { abrirBase, type DB } from '../server/db.ts';
import { sembrar } from '../server/seed.ts';
import { eventosEntre, validarEvento } from '../server/modulos/eventos.ts';
import * as g from '../server/modulos/google.ts';

const PERSONAS = new Set(['ana', 'beto']);

function base(): DB {
  const db = abrirBase(':memory:');
  sembrar(db, {
    casa: 'X', diario: 'X', moneda: 'Estrellitas', personas: [{ nombre: 'Ana', color: 'terracota' }, { nombre: 'Beto', color: 'oliva' }],
    tareas: [], premios: [], cumpleanios: [], musica: [],
  });
  return db;
}

describe('mapeo Google → dashboard', () => {
  test('evento con hora en la zona de la casa', () => {
    const f = g.desdeGoogle({ id: 'a', summary: 'Control prenatal', start: { dateTime: '2026-12-04T13:00:00Z' }, end: { dateTime: '2026-12-04T14:30:00Z' } }, PERSONAS)!;
    expect(f).toMatchObject({ dia: '2026-12-04', hora: '10:00', hora_fin: '11:30', dia_fin: null, quien: 'todos', tipo: 'evento' });
  });
  test('día completo de varios días: el fin de Google es exclusivo', () => {
    const f = g.desdeGoogle({ id: 'b', summary: 'Viaje a Encarnación', start: { date: '2026-12-26' }, end: { date: '2026-12-29' } }, PERSONAS)!;
    expect(f).toMatchObject({ dia: '2026-12-26', dia_fin: '2026-12-28', hora: null });
    const uno = g.desdeGoogle({ id: 'c', summary: 'Feriado', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } }, PERSONAS)!;
    expect(uno.dia_fin).toBeNull();
  });
  test('quién, tipo y cuenta regresiva desde extendedProperties o el título', () => {
    const p = g.desdeGoogle({
      id: 'd', summary: 'Dentista', start: { date: '2026-12-10' }, end: { date: '2026-12-11' },
      extendedProperties: { private: { casaQuien: 'beto', casaTipo: 'evento', casaCuenta: '1' } },
    }, PERSONAS)!;
    expect(p).toMatchObject({ quien: 'beto', cuenta_regresiva: true });
    const c = g.desdeGoogle({ id: 'e', summary: 'Cumple de Lucía', start: { date: '2026-12-12' }, end: { date: '2026-12-13' }, recurringEventId: 'serie1' }, PERSONAS)!;
    expect(c).toMatchObject({ tipo: 'cumple', cuenta_regresiva: true, serie_id: 'serie1' });
    const desconocido = g.desdeGoogle({ id: 'f', summary: 'x', start: { date: '2026-12-12' }, extendedProperties: { private: { casaQuien: 'nadie' } } }, PERSONAS)!;
    expect(desconocido.quien).toBe('todos');
    expect(g.desdeGoogle({ id: 'z', status: 'cancelled' }, PERSONAS)).toBeNull();
  });
  test('ida y vuelta: dashboard → Google', () => {
    const db = base();
    const v = validarEvento(db, { titulo: 'Cumple de Lucía', dia: '2026-12-12', tipo: 'cumple', quien: 'ana' });
    const cuerpo = g.haciaGoogle(v) as { start: unknown; end: unknown; recurrence: string[]; extendedProperties: { private: Record<string, string> } };
    expect(cuerpo.start).toEqual({ date: '2026-12-12' });
    expect(cuerpo.end).toEqual({ date: '2026-12-13' });
    expect(cuerpo.recurrence).toEqual(['RRULE:FREQ=YEARLY']);
    expect(cuerpo.extendedProperties.private).toEqual({ casaQuien: 'ana', casaTipo: 'cumple', casaCuenta: '1' });
    const h = g.haciaGoogle(validarEvento(db, { titulo: 'Cena', dia: '2026-12-31', hora: '23:30' })) as { end: { dateTime: string } };
    expect(h.end.dateTime).toBe('2027-01-01T00:30:00');
  });
});

// ── API falsa de Google ─────────────────────────────────────────────────────

type Llamada = { metodo: string; url: string; cuerpo: string };

function falsa(eventos: g.EventoGoogle[], llamadas: Llamada[], opciones: { refreshInvalido?: boolean } = {}) {
  return (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada);
    const metodo = init?.method ?? 'GET';
    const cuerpo = typeof init?.body === 'string' ? init.body : init?.body ? String(init.body) : '';
    llamadas.push({ metodo, url, cuerpo });
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      if (opciones.refreshInvalido) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json({ access_token: 'acc', expires_in: 3600, refresh_token: 'ref' });
    }
    if (url.includes('/calendars/primary')) return Response.json({ id: 'familia@example.com' });
    if (url.includes('/events') && metodo === 'GET') return Response.json({ items: eventos });
    if (url.includes('/events') && metodo === 'POST') {
      const b = JSON.parse(cuerpo);
      const nuevo = { ...b, id: `g${eventos.length + 1}` };
      eventos.push(nuevo);
      return Response.json(nuevo);
    }
    if (url.includes('/events/') && metodo === 'DELETE') {
      const id = decodeURIComponent(url.split('/events/')[1]!);
      eventos.splice(eventos.findIndex((e) => e.id === id), 1);
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: { message: 'no implementado' } }, { status: 500 });
  }) as typeof fetch;
}

describe('sincronización', () => {
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'cliente';
    process.env.GOOGLE_CLIENT_SECRET = 'secreto';
  });
  afterEach(() => {
    g.usarFetch(fetch);
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  });

  async function conectado(db: DB, eventos: g.EventoGoogle[], llamadas: Llamada[]) {
    g.usarFetch(falsa(eventos, llamadas));
    const url = new URL(await g.urlAutorizacion());
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
    await g.completarAutorizacion(db, `http://127.0.0.1:7790/api/google/volver?code=abc&state=${url.searchParams.get('state')}`);
    db.query(`INSERT INTO ajustes (clave, valor) VALUES ('google_calendario', '{"id":"fam@group","nombre":"Familia"}')`).run();
  }

  test('el estado de OAuth se usa una sola vez', async () => {
    const db = base();
    const llamadas: Llamada[] = [];
    await conectado(db, [], llamadas);
    expect(g.estado(db)).toMatchObject({ conectado: true, cuenta: 'familia@example.com' });
    const tokenPost = llamadas.find((l) => l.url.includes('oauth2.googleapis.com/token'))!;
    expect(tokenPost.cuerpo).toContain('code_verifier=');
    await expect(g.completarAutorizacion(db, '?code=abc&state=otro')).rejects.toThrow('no es válido');
  });

  test('trae, actualiza y borra lo que ya no está en Google', async () => {
    const db = base();
    const eventos: g.EventoGoogle[] = [
      { id: 'g1', summary: 'Ecografía', start: { dateTime: '2026-12-11T12:00:00Z' }, end: { dateTime: '2026-12-11T13:00:00Z' } },
      { id: 'g2', summary: 'Viaje', start: { date: '2026-12-26' }, end: { date: '2026-12-29' } },
    ];
    await conectado(db, eventos, []);
    expect(await g.sincronizar(db, '2026-12-04')).toBe(2);
    const dic = eventosEntre(db, '2026-12-27', '2026-12-27').filter((e) => e.origen === 'google');
    expect(dic.map((e) => e.titulo)).toEqual(['Viaje']); // el viaje aparece en días intermedios
    eventos[0]!.summary = 'Ecografía 4D';
    eventos.splice(1, 1);
    await g.sincronizar(db, '2026-12-04');
    const todos = eventosEntre(db, '2026-12-01', '2026-12-31').filter((e) => e.origen === 'google');
    expect(todos.map((e) => e.titulo)).toEqual(['Ecografía 4D']);
    expect(todos[0]).toMatchObject({ hora: '09:00' });
  });

  test('crear y borrar van primero a Google', async () => {
    const db = base();
    const eventos: g.EventoGoogle[] = [];
    const llamadas: Llamada[] = [];
    await conectado(db, eventos, llamadas);
    await g.crearEnGoogle(db, validarEvento(db, { titulo: 'Asado', dia: '2026-12-06', hora: '12:00', quien: 'beto' }), '2026-12-04');
    const post = llamadas.find((l) => l.metodo === 'POST' && l.url.includes('/calendars/fam%40group/events'))!;
    expect(JSON.parse(post.cuerpo).start).toEqual({ dateTime: '2026-12-06T12:00:00', timeZone: 'America/Asuncion' });
    const local = eventosEntre(db, '2026-12-06', '2026-12-06').find((e) => e.titulo === 'Asado')!;
    expect(local).toMatchObject({ origen: 'google', quien: 'beto' });
    await g.borrarEnGoogle(db, 'g1', null, '2026-12-04');
    expect(eventosEntre(db, '2026-12-06', '2026-12-06').some((e) => e.titulo === 'Asado')).toBe(false);
  });

  test('permiso vencido: se marca para reconectar', async () => {
    const db = base();
    await conectado(db, [], []);
    g.usarFetch(falsa([], [], { refreshInvalido: true }));
    // forzar refresh: vaciar cache desconectando el token en memoria
    await g.desconectar(db).catch(() => {});
    db.query(`INSERT INTO ajustes (clave, valor) VALUES ('google_refresh', 'viejo'), ('google_calendario', '{"id":"x","nombre":"x"}')`).run();
    await expect(g.sincronizar(db, '2026-12-04')).rejects.toThrow();
    expect(g.estado(db)).toMatchObject({ conectado: false });
    expect(g.estado(db).error).toContain('volver a conectar');
  });
});
