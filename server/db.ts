import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type DB = Database;

export const RAIZ = join(import.meta.dir, '..');

export function rutaBase(): string {
  return process.env.CASA_DB?.trim() || join(RAIZ, 'var', 'casa.sqlite');
}

/**
 * Migraciones en orden. Nunca editar una ya publicada: agregar una nueva.
 * La posición en la lista es la versión (PRAGMA user_version).
 */
const MIGRACIONES: string[] = [
  `
  CREATE TABLE personas (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    color TEXT NOT NULL,
    nacimiento TEXT,
    rol TEXT NOT NULL DEFAULT 'adulto',
    orden INTEGER NOT NULL DEFAULT 0,
    pin_hash TEXT
  );

  CREATE TABLE ajustes (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );

  CREATE TABLE eventos (
    id TEXT PRIMARY KEY,
    titulo TEXT NOT NULL,
    dia TEXT NOT NULL,
    hora TEXT,
    hora_fin TEXT,
    quien TEXT NOT NULL DEFAULT 'todos',
    tipo TEXT NOT NULL DEFAULT 'evento',
    anual INTEGER NOT NULL DEFAULT 0,
    cuenta_regresiva INTEGER NOT NULL DEFAULT 0,
    origen TEXT NOT NULL DEFAULT 'local',
    origen_id TEXT,
    creado TEXT NOT NULL
  );
  CREATE INDEX eventos_dia ON eventos(dia);

  CREATE TABLE tareas (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    icono TEXT NOT NULL DEFAULT '✅',
    modo TEXT NOT NULL,
    persona TEXT,
    turno_personas TEXT,
    dias TEXT NOT NULL DEFAULT '1234567',
    fecha TEXT,
    momento TEXT NOT NULL DEFAULT 'cualquiera',
    estrellitas INTEGER NOT NULL DEFAULT 1,
    desde TEXT NOT NULL,
    archivada TEXT,
    creada TEXT NOT NULL
  );

  CREATE TABLE tareas_hechas (
    tarea_id TEXT NOT NULL REFERENCES tareas(id),
    dia TEXT NOT NULL,
    persona TEXT NOT NULL REFERENCES personas(id),
    hecha TEXT NOT NULL,
    PRIMARY KEY (tarea_id, dia)
  );

  CREATE TABLE estrellitas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    persona TEXT NOT NULL REFERENCES personas(id),
    cantidad INTEGER NOT NULL,
    motivo TEXT NOT NULL,
    tarea_id TEXT,
    dia TEXT,
    canje_id TEXT,
    cuando TEXT NOT NULL
  );
  CREATE INDEX estrellitas_persona ON estrellitas(persona);

  CREATE TABLE premios (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    icono TEXT NOT NULL DEFAULT '🎁',
    costo INTEGER NOT NULL,
    archivado TEXT,
    orden INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE canjes (
    id TEXT PRIMARY KEY,
    premio_id TEXT NOT NULL REFERENCES premios(id),
    persona TEXT NOT NULL REFERENCES personas(id),
    estado TEXT NOT NULL DEFAULT 'pendiente',
    pedido TEXT NOT NULL,
    decidido TEXT,
    decidido_por TEXT
  );

  CREATE TABLE compras (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    cantidad TEXT NOT NULL DEFAULT '',
    seccion TEXT NOT NULL DEFAULT 'Otros',
    comprado TEXT,
    creado TEXT NOT NULL
  );

  CREATE TABLE cenas (
    dia TEXT PRIMARY KEY,
    plato TEXT NOT NULL,
    cocina TEXT
  );

  CREATE TABLE notas (
    id TEXT PRIMARY KEY,
    texto TEXT NOT NULL,
    autor TEXT,
    creada TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE eventos ADD COLUMN dia_fin TEXT;
  ALTER TABLE eventos ADD COLUMN serie_id TEXT;
  CREATE UNIQUE INDEX eventos_origen ON eventos(origen, origen_id) WHERE origen_id IS NOT NULL;
  `,
  `
  ALTER TABLE cenas ADD COLUMN ingredientes TEXT;
  `,
];

export function abrirBase(ruta = rutaBase()): DB {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const db = new Database(ruta, { create: true, strict: true });
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrar(db);
  return db;
}

export function migrar(db: DB): void {
  const actual = db.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version;
  for (let v = actual; v < MIGRACIONES.length; v++) {
    db.transaction(() => {
      db.exec(MIGRACIONES[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    })();
  }
}

export function nuevoId(prefijo: string): string {
  return `${prefijo}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function ahoraISO(): string {
  return new Date().toISOString();
}
