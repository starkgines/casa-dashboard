import { type DB, abrirBase, nuevoId, ahoraISO } from './db.ts';
import { leerFamilia, rutaFamilia, type ConfigFamilia } from './config.ts';
import { crearTarea } from './modulos/tareas.ts';
import { hoy } from './lib/fechas.ts';

export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function marcado(db: DB, clave: string): boolean {
  return !!db.query('SELECT 1 FROM ajustes WHERE clave = ?').get(clave);
}
function marcar(db: DB, clave: string, valor = '1'): void {
  db.query('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(clave, valor);
}

/**
 * Siembra idempotente: agrega personas nuevas; tareas, premios y cumpleaños
 * solo la primera vez (después se editan desde la app, no desde el archivo).
 */
export function sembrar(db: DB, cfg: ConfigFamilia = leerFamilia()): { personas: number; tareas: number; premios: number; cumples: number } {
  const r = { personas: 0, tareas: 0, premios: 0, cumples: 0 };
  db.transaction(() => {
    cfg.personas.forEach((p, i) => {
      r.personas += db
        .query(`INSERT INTO personas (id, nombre, color, nacimiento, rol, orden) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
        .run(slug(p.nombre), p.nombre, p.color || 'terracota', p.nacimiento ?? null, p.rol ?? 'adulto', i).changes;
    });
    const idDe = (nombre?: string) => (nombre ? slug(nombre) : null);

    if (!marcado(db, 'sembrado_tareas')) {
      const dia = hoy();
      for (const t of cfg.tareas) {
        crearTarea(db, {
          nombre: t.nombre, icono: t.icono, modo: t.modo, persona: idDe(t.persona),
          turno_personas: (t.turno ?? []).map((n) => slug(n)), dias: t.dias, momento: t.momento, estrellitas: t.estrellitas, desde: dia,
        }, dia);
        r.tareas++;
      }
      marcar(db, 'sembrado_tareas');
    }
    if (!marcado(db, 'sembrado_premios')) {
      cfg.premios.forEach((p, i) => {
        db.query('INSERT INTO premios (id, nombre, icono, costo, orden) VALUES (?, ?, ?, ?, ?)').run(nuevoId('premio'), p.nombre, p.icono ?? '🎁', p.costo, i);
        r.premios++;
      });
      marcar(db, 'sembrado_premios');
    }
    if (!marcado(db, 'sembrado_cumples')) {
      for (const c of cfg.cumpleanios) {
        db.query(
          `INSERT INTO eventos (id, titulo, dia, quien, tipo, anual, cuenta_regresiva, creado) VALUES (?, ?, ?, 'todos', 'cumple', 1, 1, ?)`,
        ).run(nuevoId('evento'), `Cumple de ${c.nombre}`, c.fecha, ahoraISO());
        r.cumples++;
      }
      marcar(db, 'sembrado_cumples');
    }
  })();
  return r;
}

if (import.meta.main) {
  const db = abrirBase();
  const r = sembrar(db);
  console.log(`Familia desde ${rutaFamilia()}`);
  console.log(`Sembrado: ${r.personas} personas nuevas, ${r.tareas} tareas, ${r.premios} premios, ${r.cumples} cumpleaños.`);
}
