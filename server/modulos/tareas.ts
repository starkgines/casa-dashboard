import { type DB, nuevoId, ahoraISO } from '../db.ts';
import { type Dia, esDia, diaSemana, sumarDias, diferenciaDias } from '../lib/fechas.ts';

export type Modo = 'persona' | 'ambos' | 'turnos';
export type Momento = 'manana' | 'tarde' | 'noche' | 'cualquiera';
export const MOMENTOS: Momento[] = ['manana', 'tarde', 'noche', 'cualquiera'];

export type Tarea = {
  id: string;
  nombre: string;
  icono: string;
  modo: Modo;
  persona: string | null;
  turno_personas: string[];
  dias: string;
  fecha: Dia | null;
  momento: Momento;
  estrellitas: number;
  desde: Dia;
  archivada: string | null;
  creada: string;
};

type FilaTarea = Omit<Tarea, 'turno_personas'> & { turno_personas: string | null };

function deFila(f: FilaTarea): Tarea {
  return { ...f, turno_personas: f.turno_personas ? (JSON.parse(f.turno_personas) as string[]) : [] };
}

export function listarTareas(db: DB, incluirArchivadas = false): Tarea[] {
  const filas = db
    .query<FilaTarea, []>(`SELECT * FROM tareas ${incluirArchivadas ? '' : 'WHERE archivada IS NULL'} ORDER BY creada`)
    .all();
  return filas.map(deFila);
}

export function obtenerTarea(db: DB, id: string): Tarea | null {
  const f = db.query<FilaTarea, [string]>('SELECT * FROM tareas WHERE id = ?').get(id);
  return f ? deFila(f) : null;
}

/** ¿La tarea corresponde a ese día? */
export function tocaEl(t: Tarea, dia: Dia): boolean {
  if (dia < t.desde) return false;
  if (t.archivada && dia >= t.archivada.slice(0, 10)) return false;
  if (t.fecha) return dia === t.fecha;
  return t.dias.includes(String(diaSemana(dia)));
}

/** Cantidad de veces que tocó la tarea en [desde, dia). */
export function ocurrenciasAntes(t: Tarea, dia: Dia): number {
  if (t.fecha) return 0;
  const total = diferenciaDias(t.desde, dia);
  if (total <= 0) return 0;
  const semanas = Math.floor(total / 7);
  let n = semanas * t.dias.length;
  for (let i = semanas * 7; i < total; i++) {
    if (t.dias.includes(String(diaSemana(sumarDias(t.desde, i))))) n++;
  }
  return n;
}

/** A quién le toca ese día (null = cualquiera de los dos). */
export function asignadoA(t: Tarea, dia: Dia): string | null {
  if (t.modo === 'persona') return t.persona;
  if (t.modo === 'turnos' && t.turno_personas.length) {
    return t.turno_personas[ocurrenciasAntes(t, dia) % t.turno_personas.length]!;
  }
  return null;
}

export type TareaDelDia = {
  id: string;
  nombre: string;
  icono: string;
  modo: Modo;
  momento: Momento;
  estrellitas: number;
  asignado: string | null;
  turno: boolean;
  hecha: { persona: string; cuando: string } | null;
};

export function tareasDelDia(db: DB, dia: Dia): TareaDelDia[] {
  const hechas = new Map(
    db
      .query<{ tarea_id: string; persona: string; hecha: string }, [string]>(
        'SELECT tarea_id, persona, hecha FROM tareas_hechas WHERE dia = ?',
      )
      .all(dia)
      .map((h) => [h.tarea_id, h]),
  );
  return listarTareas(db, true)
    .filter((t) => tocaEl(t, dia))
    .map((t) => {
      const h = hechas.get(t.id);
      return {
        id: t.id,
        nombre: t.nombre,
        icono: t.icono,
        modo: t.modo,
        momento: t.momento,
        estrellitas: t.estrellitas,
        asignado: asignadoA(t, dia),
        turno: t.modo === 'turnos',
        hecha: h ? { persona: h.persona, cuando: h.hecha } : null,
      };
    })
    .sort((a, b) => MOMENTOS.indexOf(a.momento) - MOMENTOS.indexOf(b.momento));
}

export class ErrorCasa extends Error {
  constructor(message: string, public estado = 400) {
    super(message);
  }
}

function existePersona(db: DB, id: string): boolean {
  return !!db.query('SELECT 1 FROM personas WHERE id = ?').get(id);
}

export function marcar(db: DB, tareaId: string, dia: Dia, persona: string): void {
  const t = obtenerTarea(db, tareaId);
  if (!t) throw new ErrorCasa('La tarea no existe', 404);
  if (!esDia(dia) || !tocaEl(t, dia)) throw new ErrorCasa('Esa tarea no corresponde a ese día');
  if (!existePersona(db, persona)) throw new ErrorCasa('Persona desconocida');
  db.transaction(() => {
    const ya = db.query('SELECT 1 FROM tareas_hechas WHERE tarea_id = ? AND dia = ?').get(tareaId, dia);
    if (ya) return;
    const cuando = ahoraISO();
    db.query('INSERT INTO tareas_hechas (tarea_id, dia, persona, hecha) VALUES (?, ?, ?, ?)').run(tareaId, dia, persona, cuando);
    if (t.estrellitas > 0) {
      db.query(
        `INSERT INTO estrellitas (persona, cantidad, motivo, tarea_id, dia, cuando) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(persona, t.estrellitas, t.nombre, tareaId, dia, cuando);
    }
  })();
}

export function desmarcar(db: DB, tareaId: string, dia: Dia): void {
  db.transaction(() => {
    db.query('DELETE FROM tareas_hechas WHERE tarea_id = ? AND dia = ?').run(tareaId, dia);
    db.query('DELETE FROM estrellitas WHERE tarea_id = ? AND dia = ? AND cantidad > 0').run(tareaId, dia);
  })();
}

export type NuevaTarea = {
  nombre: string;
  icono?: string;
  modo: Modo;
  persona?: string | null;
  turno_personas?: string[];
  dias?: string;
  fecha?: Dia | null;
  momento?: Momento;
  estrellitas?: number;
  desde?: Dia;
};

export function validarTarea(db: DB, e: NuevaTarea, hoyDia: Dia): Omit<Tarea, 'id' | 'creada' | 'archivada'> {
  const nombre = String(e.nombre ?? '').trim();
  if (!nombre) throw new ErrorCasa('La tarea necesita un nombre');
  if (nombre.length > 80) throw new ErrorCasa('El nombre es muy largo');
  if (!['persona', 'ambos', 'turnos'].includes(e.modo)) throw new ErrorCasa('Modo inválido');
  const persona = e.modo === 'persona' ? String(e.persona ?? '') : null;
  if (persona !== null && !existePersona(db, persona)) throw new ErrorCasa('Elegí para quién es la tarea');
  const turno = e.modo === 'turnos' ? (e.turno_personas ?? []).filter((p) => existePersona(db, p)) : [];
  if (e.modo === 'turnos' && turno.length < 2) throw new ErrorCasa('Para turnarse hacen falta dos personas');
  const fecha = e.fecha ? String(e.fecha) : null;
  if (fecha !== null && !esDia(fecha)) throw new ErrorCasa('Fecha inválida');
  const dias = [...new Set(String(e.dias ?? '1234567').replace(/[^1-7]/g, ''))].sort().join('');
  if (!fecha && !dias) throw new ErrorCasa('Elegí al menos un día');
  const momento = e.momento ?? 'cualquiera';
  if (!MOMENTOS.includes(momento)) throw new ErrorCasa('Momento inválido');
  const estrellitas = Math.trunc(Number(e.estrellitas ?? 1));
  if (!Number.isFinite(estrellitas) || estrellitas < 0 || estrellitas > 100) throw new ErrorCasa('Estrellitas entre 0 y 100');
  const desde = e.desde && esDia(e.desde) ? e.desde : hoyDia;
  return {
    nombre, icono: String(e.icono || '✅').slice(0, 8), modo: e.modo, persona, turno_personas: turno,
    dias: fecha ? '' : dias, fecha, momento, estrellitas, desde: fecha && fecha < desde ? fecha : desde,
  };
}

export function crearTarea(db: DB, e: NuevaTarea, hoyDia: Dia, id = nuevoId('tarea')): Tarea {
  const v = validarTarea(db, e, hoyDia);
  db.query(
    `INSERT INTO tareas (id, nombre, icono, modo, persona, turno_personas, dias, fecha, momento, estrellitas, desde, creada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, v.nombre, v.icono, v.modo, v.persona, v.turno_personas.length ? JSON.stringify(v.turno_personas) : null,
    v.dias, v.fecha, v.momento, v.estrellitas, v.desde, ahoraISO());
  return obtenerTarea(db, id)!;
}

/** Editar: el historial (hechas/estrellitas) se mantiene; los turnos se recalculan desde 'desde'. */
export function editarTarea(db: DB, id: string, e: NuevaTarea, hoyDia: Dia): Tarea {
  const t = obtenerTarea(db, id);
  if (!t) throw new ErrorCasa('La tarea no existe', 404);
  const v = validarTarea(db, { ...e, desde: e.desde ?? t.desde }, hoyDia);
  db.query(
    `UPDATE tareas SET nombre=?, icono=?, modo=?, persona=?, turno_personas=?, dias=?, fecha=?, momento=?, estrellitas=?, desde=? WHERE id=?`,
  ).run(v.nombre, v.icono, v.modo, v.persona, v.turno_personas.length ? JSON.stringify(v.turno_personas) : null,
    v.dias, v.fecha, v.momento, v.estrellitas, v.desde, id);
  return obtenerTarea(db, id)!;
}

export function archivarTarea(db: DB, id: string, hoyDia: Dia): void {
  const r = db.query('UPDATE tareas SET archivada = ? WHERE id = ? AND archivada IS NULL').run(hoyDia, id);
  if (!r.changes) throw new ErrorCasa('La tarea no existe', 404);
}

// ── Estrellitas, premios y canjes ───────────────────────────────────────────

export function saldo(db: DB, persona: string): number {
  return db.query<{ s: number | null }, [string]>('SELECT SUM(cantidad) AS s FROM estrellitas WHERE persona = ?').get(persona)?.s ?? 0;
}

/** Estrellitas reservadas por canjes pendientes. */
export function reservado(db: DB, persona: string): number {
  return (
    db
      .query<{ s: number | null }, [string]>(
        `SELECT SUM(p.costo) AS s FROM canjes c JOIN premios p ON p.id = c.premio_id WHERE c.persona = ? AND c.estado = 'pendiente'`,
      )
      .get(persona)?.s ?? 0
  );
}

export function movimientos(db: DB, persona: string, limite = 20) {
  return db
    .query<{ cantidad: number; motivo: string; cuando: string; dia: string | null }, [string, number]>(
      'SELECT cantidad, motivo, cuando, dia FROM estrellitas WHERE persona = ? ORDER BY cuando DESC, id DESC LIMIT ?',
    )
    .all(persona, limite);
}

export function pedirCanje(db: DB, premioId: string, persona: string): string {
  const p = db.query<{ costo: number; archivado: string | null }, [string]>('SELECT costo, archivado FROM premios WHERE id = ?').get(premioId);
  if (!p || p.archivado) throw new ErrorCasa('El premio no existe', 404);
  if (!existePersona(db, persona)) throw new ErrorCasa('Persona desconocida');
  const disponible = saldo(db, persona) - reservado(db, persona);
  if (disponible < p.costo) throw new ErrorCasa(`Te faltan ${p.costo - disponible} Estrellitas`);
  const id = nuevoId('canje');
  db.query('INSERT INTO canjes (id, premio_id, persona, pedido) VALUES (?, ?, ?, ?)').run(id, premioId, persona, ahoraISO());
  return id;
}

export function decidirCanje(db: DB, canjeId: string, por: string, aprobar: boolean): void {
  db.transaction(() => {
    const c = db
      .query<{ persona: string; estado: string; nombre: string; costo: number }, [string]>(
        `SELECT c.persona, c.estado, p.nombre, p.costo FROM canjes c JOIN premios p ON p.id = c.premio_id WHERE c.id = ?`,
      )
      .get(canjeId);
    if (!c) throw new ErrorCasa('El canje no existe', 404);
    if (c.estado !== 'pendiente') throw new ErrorCasa('Ese canje ya se decidió');
    if (c.persona === por) throw new ErrorCasa('Lo tiene que aprobar la otra persona', 403);
    if (!existePersona(db, por)) throw new ErrorCasa('Persona desconocida');
    const cuando = ahoraISO();
    db.query('UPDATE canjes SET estado = ?, decidido = ?, decidido_por = ? WHERE id = ?')
      .run(aprobar ? 'aprobado' : 'rechazado', cuando, por, canjeId);
    if (aprobar) {
      db.query('INSERT INTO estrellitas (persona, cantidad, motivo, canje_id, cuando) VALUES (?, ?, ?, ?, ?)')
        .run(c.persona, -c.costo, `Canjeó: ${c.nombre}`, canjeId, cuando);
    }
  })();
}

/**
 * Racha: días seguidos (hacia atrás) en que la persona completó todo lo suyo.
 * Hoy cuenta solo si ya está completo; días sin tareas propias no cortan la racha.
 */
export function racha(db: DB, persona: string, dia: Dia, maxDias = 120): number {
  let n = 0;
  for (let i = 0; i < maxDias; i++) {
    const d = sumarDias(dia, -i);
    const propias = tareasDelDia(db, d).filter((t) => t.asignado === persona);
    if (!propias.length) continue;
    const completas = propias.every((t) => t.hecha);
    if (completas) n++;
    else if (i === 0) continue;
    else break;
  }
  return n;
}
