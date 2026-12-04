import { type DB, nuevoId, ahoraISO } from '../db.ts';
import { type Dia, esDia } from '../lib/fechas.ts';
import { ErrorCasa } from './tareas.ts';

// ── Compras ─────────────────────────────────────────────────────────────────

export const SECCIONES = ['Verdulería', 'Carnicería', 'Almacén', 'Lácteos', 'Panadería', 'Bebé', 'Limpieza', 'Farmacia', 'Otros'] as const;

/** Sección sugerida por palabras clave (el usuario puede cambiarla). */
export function adivinarSeccion(nombre: string): string {
  const n = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const reglas: [RegExp, string][] = [
    [/panal|toallita|mamadera|chupete|bebe|formula/, 'Bebé'],
    [/tomate|cebolla|papa|mandioca|banana|manzana|lechuga|zanahoria|locote|naranja|limon|fruta|verdura|ajo|zapallo|batata/, 'Verdulería'],
    [/carne|pollo|chorizo|milanesa|bife|costilla|cerdo|pescado|molida/, 'Carnicería'],
    [/leche|queso|yogur|manteca|crema|huevo/, 'Lácteos'],
    [/pan\b|galleta|chipa|facturas|torta/, 'Panadería'],
    [/detergente|lavandina|jabon|esponja|papel higienico|suavizante|desodorante de ambiente|bolsa de basura/, 'Limpieza'],
    [/remedio|paracetamol|ibuprofeno|vitamina|curita|alcohol/, 'Farmacia'],
    [/arroz|fideo|yerba|azucar|sal\b|aceite|harina|cafe|te\b|poroto|lenteja|enlatad|galletita|cocido/, 'Almacén'],
  ];
  return reglas.find(([re]) => re.test(n))?.[1] ?? 'Otros';
}

export type Compra = { id: string; nombre: string; cantidad: string; seccion: string; comprado: string | null; creado: string };

export function listarCompras(db: DB): Compra[] {
  // Lo comprado hace más de 1 día desaparece de la lista.
  const limite = new Date(Date.now() - 86_400_000).toISOString();
  return db
    .query<Compra, [string]>('SELECT * FROM compras WHERE comprado IS NULL OR comprado > ? ORDER BY comprado IS NOT NULL, creado')
    .all(limite);
}

export function agregarCompra(db: DB, nombre: string, cantidad = '', seccion?: string): string {
  const n = String(nombre ?? '').trim();
  if (!n) throw new ErrorCasa('Escribí qué hay que comprar');
  if (n.length > 80) throw new ErrorCasa('Nombre muy largo');
  const s = seccion && (SECCIONES as readonly string[]).includes(seccion) ? seccion : adivinarSeccion(n);
  // Si ya está pendiente, no duplicar.
  const ya = db.query<{ id: string }, [string]>('SELECT id FROM compras WHERE comprado IS NULL AND lower(nombre) = lower(?)').get(n);
  if (ya) return ya.id;
  const id = nuevoId('compra');
  db.query('INSERT INTO compras (id, nombre, cantidad, seccion, creado) VALUES (?, ?, ?, ?, ?)').run(id, n, String(cantidad ?? '').slice(0, 30), s, ahoraISO());
  return id;
}

export function marcarCompra(db: DB, id: string, comprado: boolean): void {
  const r = db.query('UPDATE compras SET comprado = ? WHERE id = ?').run(comprado ? ahoraISO() : null, id);
  if (!r.changes) throw new ErrorCasa('No existe', 404);
}

export function borrarCompra(db: DB, id: string): void {
  db.query('DELETE FROM compras WHERE id = ?').run(id);
}

// ── Cenas ───────────────────────────────────────────────────────────────────

export type Cena = { dia: Dia; plato: string; cocina: string | null };

export function cenasEntre(db: DB, desde: Dia, hasta: Dia): Cena[] {
  return db.query<Cena, [string, string]>('SELECT * FROM cenas WHERE dia BETWEEN ? AND ? ORDER BY dia').all(desde, hasta);
}

export function guardarCena(db: DB, dia: Dia, plato: string, cocina: string | null): void {
  if (!esDia(dia)) throw new ErrorCasa('Fecha inválida');
  const p = String(plato ?? '').trim();
  if (!p) {
    db.query('DELETE FROM cenas WHERE dia = ?').run(dia);
    return;
  }
  if (cocina && !db.query('SELECT 1 FROM personas WHERE id = ?').get(cocina)) throw new ErrorCasa('Persona desconocida');
  db.query('INSERT INTO cenas (dia, plato, cocina) VALUES (?, ?, ?) ON CONFLICT(dia) DO UPDATE SET plato = excluded.plato, cocina = excluded.cocina')
    .run(dia, p.slice(0, 80), cocina || null);
}

// ── Notas ───────────────────────────────────────────────────────────────────

export type Nota = { id: string; texto: string; autor: string | null; creada: string };

export function ultimaNota(db: DB): Nota | null {
  return db.query<Nota, []>('SELECT * FROM notas ORDER BY creada DESC LIMIT 1').get() ?? null;
}

export function dejarNota(db: DB, texto: string, autor: string | null): string {
  const t = String(texto ?? '').trim();
  if (t.length > 280) throw new ErrorCasa('La nota es muy larga (máx. 280)');
  const id = nuevoId('nota');
  db.query('INSERT INTO notas (id, texto, autor, creada) VALUES (?, ?, ?, ?)').run(id, t, autor || null, ahoraISO());
  return id;
}
