import { type DB, nuevoId, ahoraISO } from '../db.ts';
import { type Dia, esDia, proximoAniversario, diferenciaDias, sumarDias } from '../lib/fechas.ts';
import { ErrorCasa } from './tareas.ts';

export type Tipo = 'evento' | 'cumple' | 'viaje' | 'feriado';

export type Evento = {
  id: string;
  titulo: string;
  dia: Dia;
  dia_fin: Dia | null; // eventos de varios días (inclusive)
  hora: string | null;
  hora_fin: string | null;
  quien: string; // id de persona o 'todos'
  tipo: Tipo;
  anual: boolean;
  cuenta_regresiva: boolean;
  origen: 'local' | 'google' | 'ical' | 'sistema';
  serie: boolean; // instancia de un evento que se repite (Google)
};

type Fila = {
  id: string; titulo: string; dia: string; dia_fin: string | null; hora: string | null; hora_fin: string | null; quien: string;
  tipo: string; anual: number; cuenta_regresiva: number; origen: string; origen_id: string | null; serie_id: string | null;
};

const deFila = (f: Fila): Evento => ({
  id: f.id, titulo: f.titulo, dia: f.dia, dia_fin: f.dia_fin, hora: f.hora, hora_fin: f.hora_fin, quien: f.quien,
  tipo: f.tipo as Tipo, anual: !!f.anual, cuenta_regresiva: !!f.cuenta_regresiva, origen: f.origen as Evento['origen'], serie: !!f.serie_id,
});

export function obtenerEvento(db: DB, id: string): (Evento & { origen_id: string | null; serie_id: string | null }) | null {
  const f = db.query<Fila, [string]>('SELECT * FROM eventos WHERE id = ?').get(id);
  return f ? { ...deFila(f), origen_id: f.origen_id, serie_id: f.serie_id } : null;
}

// ── Feriados de Paraguay ────────────────────────────────────────────────────

/** Domingo de Pascua (algoritmo anónimo gregoriano). */
export function pascua(anio: number): Dia {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const FERIADOS_FIJOS: [string, string, boolean][] = [
  ['01-01', 'Año Nuevo', true],
  ['03-01', 'Día de los Héroes', false],
  ['05-01', 'Día del Trabajador', false],
  ['05-14', 'Independencia', false],
  ['05-15', 'Independencia', false],
  ['06-12', 'Paz del Chaco', false],
  ['08-15', 'Fundación de Asunción', false],
  ['09-29', 'Victoria de Boquerón', false],
  ['12-08', 'Virgen de Caacupé', false],
  ['12-25', 'Navidad', true],
];

export function feriados(anio: number): Evento[] {
  const fijos = FERIADOS_FIJOS.map(([md, titulo, cuenta]) => ({ dia: `${anio}-${md}`, titulo, cuenta }));
  const p = pascua(anio);
  const moviles = [
    { dia: sumarDias(p, -3), titulo: 'Jueves Santo', cuenta: false },
    { dia: sumarDias(p, -2), titulo: 'Viernes Santo', cuenta: false },
  ];
  return [...fijos, ...moviles].map((f) => ({
    id: `feriado_${f.dia}`, titulo: f.titulo, dia: f.dia, dia_fin: null, hora: null, hora_fin: null, quien: 'todos',
    tipo: 'feriado' as const, anual: false, cuenta_regresiva: f.cuenta, origen: 'sistema' as const, serie: false,
  }));
}

// ── Consultas ───────────────────────────────────────────────────────────────

function cumplesDePersonas(db: DB): Evento[] {
  return db
    .query<{ id: string; nombre: string; nacimiento: string }, []>('SELECT id, nombre, nacimiento FROM personas WHERE nacimiento IS NOT NULL')
    .all()
    .map((p) => ({
      id: `cumple_${p.id}`, titulo: `Cumple de ${p.nombre}`, dia: p.nacimiento, dia_fin: null, hora: null, hora_fin: null,
      quien: p.id, tipo: 'cumple' as const, anual: true, cuenta_regresiva: true, origen: 'sistema' as const, serie: false,
    }));
}

/** Eventos que tocan [desde, hasta], con los anuales proyectados al año que corresponde. */
export function eventosEntre(db: DB, desde: Dia, hasta: Dia): Evento[] {
  if (!esDia(desde) || !esDia(hasta) || hasta < desde) throw new ErrorCasa('Rango de fechas inválido');
  const unicos = db
    .query<Fila, [string, string]>('SELECT * FROM eventos WHERE anual = 0 AND dia <= ? AND COALESCE(dia_fin, dia) >= ?')
    .all(hasta, desde)
    .map(deFila);
  const anuales = [...db.query<Fila, []>('SELECT * FROM eventos WHERE anual = 1').all().map(deFila), ...cumplesDePersonas(db)];
  const proyectados: Evento[] = [];
  for (const e of anuales) {
    let d = proximoAniversario(e.dia, desde > e.dia ? desde : e.dia);
    while (d <= hasta) {
      proyectados.push({ ...e, dia: d });
      d = proximoAniversario(e.dia, sumarDias(d, 1));
    }
  }
  const anios = new Set([Number(desde.slice(0, 4)), Number(hasta.slice(0, 4))]);
  const fer = [...anios].flatMap(feriados).filter((f) => f.dia >= desde && f.dia <= hasta);
  return [...unicos, ...proyectados, ...fer].sort(
    (a, b) => a.dia.localeCompare(b.dia) || (a.hora ?? '').localeCompare(b.hora ?? ''),
  );
}

export type Cuenta = { titulo: string; dia: Dia; faltan: number; tipo: Tipo; quien: string };

export function cuentasRegresivas(db: DB, hoyDia: Dia, horizonte = 90, max = 4): Cuenta[] {
  return eventosEntre(db, hoyDia, sumarDias(hoyDia, horizonte))
    .filter((e) => e.cuenta_regresiva)
    .map((e) => ({ titulo: e.titulo, dia: e.dia, faltan: diferenciaDias(hoyDia, e.dia), tipo: e.tipo, quien: e.quien }))
    .slice(0, max);
}

// ── Escritura (eventos locales) ─────────────────────────────────────────────

export type NuevoEvento = {
  titulo: string; dia: Dia; dia_fin?: Dia | null; hora?: string | null; hora_fin?: string | null; quien?: string;
  tipo?: Tipo; anual?: boolean; cuenta_regresiva?: boolean;
};
export type EventoValido = Required<Omit<NuevoEvento, 'tipo'>> & { tipo: 'evento' | 'cumple' | 'viaje' };

const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validarEvento(db: DB, e: NuevoEvento): EventoValido {
  const titulo = String(e.titulo ?? '').trim();
  if (!titulo) throw new ErrorCasa('El evento necesita un título');
  if (titulo.length > 120) throw new ErrorCasa('El título es muy largo');
  if (!esDia(e.dia)) throw new ErrorCasa('Fecha inválida');
  const dia_fin = e.dia_fin ? String(e.dia_fin) : null;
  if (dia_fin !== null && (!esDia(dia_fin) || dia_fin < e.dia)) throw new ErrorCasa('La fecha de fin tiene que ser igual o posterior al inicio');
  const hora = e.hora ? String(e.hora) : null;
  const hora_fin = e.hora_fin ? String(e.hora_fin) : null;
  if (hora && !RE_HORA.test(hora)) throw new ErrorCasa('Hora inválida (HH:MM)');
  if (hora_fin && !RE_HORA.test(hora_fin)) throw new ErrorCasa('Hora de fin inválida (HH:MM)');
  if (!hora && hora_fin) throw new ErrorCasa('Falta la hora de inicio');
  if (hora && hora_fin && hora_fin <= hora && !dia_fin) throw new ErrorCasa('La hora de fin tiene que ser después del inicio');
  const quien = e.quien || 'todos';
  if (quien !== 'todos' && !db.query('SELECT 1 FROM personas WHERE id = ?').get(quien)) throw new ErrorCasa('Persona desconocida');
  const tipo = e.tipo ?? 'evento';
  if (tipo !== 'evento' && tipo !== 'cumple' && tipo !== 'viaje') throw new ErrorCasa('Tipo inválido');
  const anual = e.anual ?? tipo === 'cumple';
  if (anual && dia_fin && dia_fin !== e.dia) throw new ErrorCasa('Un evento anual no puede durar varios días');
  return {
    titulo, dia: e.dia, dia_fin: dia_fin === e.dia ? null : dia_fin, hora, hora_fin, quien, tipo, anual,
    cuenta_regresiva: e.cuenta_regresiva ?? tipo === 'cumple',
  } as EventoValido;
}

export function crearEventoLocal(db: DB, v: EventoValido): string {
  const id = nuevoId('evento');
  db.query(
    `INSERT INTO eventos (id, titulo, dia, dia_fin, hora, hora_fin, quien, tipo, anual, cuenta_regresiva, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, v.titulo, v.dia, v.dia_fin, v.hora, v.hora_fin, v.quien, v.tipo, v.anual ? 1 : 0, v.cuenta_regresiva ? 1 : 0, ahoraISO());
  return id;
}

export function editarEventoLocal(db: DB, id: string, v: EventoValido): void {
  const r = db
    .query(`UPDATE eventos SET titulo=?, dia=?, dia_fin=?, hora=?, hora_fin=?, quien=?, tipo=?, anual=?, cuenta_regresiva=? WHERE id=? AND origen='local'`)
    .run(v.titulo, v.dia, v.dia_fin, v.hora, v.hora_fin, v.quien, v.tipo, v.anual ? 1 : 0, v.cuenta_regresiva ? 1 : 0, id);
  if (!r.changes) throw new ErrorCasa('El evento no existe o no se puede editar', 404);
}

export function borrarEventoLocal(db: DB, id: string): void {
  const r = db.query(`DELETE FROM eventos WHERE id = ? AND origen = 'local'`).run(id);
  if (!r.changes) throw new ErrorCasa('El evento no existe o no se puede borrar', 404);
}

/** Atajo para pruebas y siembra: valida y guarda localmente. */
export function crearEvento(db: DB, e: NuevoEvento): string {
  return crearEventoLocal(db, validarEvento(db, e));
}

// ── Eventos de calendarios externos (Google, iCal) ─────────────────────────

export type FilaExterna = {
  titulo: string; dia: Dia; dia_fin: Dia | null; hora: string | null; hora_fin: string | null;
  quien: string; tipo: 'evento' | 'cumple' | 'viaje'; cuenta_regresiva: boolean; origen_id: string; serie_id: string | null;
};

/** Refleja exactamente `filas` como los eventos de ese origen: inserta, actualiza y borra lo que ya no está. */
export function aplicarExternos(db: DB, origen: 'google' | 'ical', filas: FilaExterna[]): void {
  db.transaction(() => {
    const vistos = new Set<string>();
    const up = db.query(
      `INSERT INTO eventos (id, titulo, dia, dia_fin, hora, hora_fin, quien, tipo, anual, cuenta_regresiva, origen, origen_id, serie_id, creado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
       ON CONFLICT(origen, origen_id) WHERE origen_id IS NOT NULL DO UPDATE SET
         titulo = excluded.titulo, dia = excluded.dia, dia_fin = excluded.dia_fin, hora = excluded.hora, hora_fin = excluded.hora_fin,
         quien = excluded.quien, tipo = excluded.tipo, cuenta_regresiva = excluded.cuenta_regresiva, serie_id = excluded.serie_id`,
    );
    for (const f of filas) {
      vistos.add(f.origen_id);
      up.run(nuevoId('evento'), f.titulo, f.dia, f.dia_fin, f.hora, f.hora_fin, f.quien, f.tipo, f.cuenta_regresiva ? 1 : 0, origen, f.origen_id, f.serie_id, ahoraISO());
    }
    const existentes = db.query<{ origen_id: string }, [string]>('SELECT origen_id FROM eventos WHERE origen = ?').all(origen);
    const borrar = db.query('DELETE FROM eventos WHERE origen = ? AND origen_id = ?');
    for (const { origen_id } of existentes) if (!vistos.has(origen_id)) borrar.run(origen, origen_id);
  })();
}
