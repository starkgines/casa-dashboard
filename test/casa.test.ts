import { describe, expect, test } from 'bun:test';
import { abrirBase, type DB } from '../server/db.ts';
import { sembrar } from '../server/seed.ts';
import type { ConfigFamilia } from '../server/config.ts';
import {
  asignadoA, crearTarea, decidirCanje, desmarcar, marcar, ocurrenciasAntes, pedirCanje, racha, saldo, reservado, tareasDelDia, tocaEl,
} from '../server/modulos/tareas.ts';
import { cuentasRegresivas, eventosEntre, crearEvento, pascua } from '../server/modulos/eventos.ts';
import { adivinarSeccion, agregarCompra, listarCompras, guardarCena, cenasEntre, platosRecientes, ingredientesALista, marcarCompra, limpiarComprados, limpiarIngredientes } from '../server/modulos/casa.ts';
import { diaSemana, hoy, lunesDe, proximoAniversario, sumarDias, esDia } from '../server/lib/fechas.ts';
import { esIpLocal } from '../server/red.ts';

const FAMILIA: ConfigFamilia = {
  casa: 'Casa Test', diario: 'Diario', moneda: 'Estrellitas',
  personas: [
    { nombre: 'Ana', color: 'terracota', nacimiento: '1990-12-10' },
    { nombre: 'Beto', color: 'oliva', nacimiento: '1989-02-29' },
  ],
  tareas: [], premios: [{ nombre: 'Peli', costo: 5 }], cumpleanios: [], musica: [],
};

function base(): DB {
  const db = abrirBase(':memory:');
  sembrar(db, FAMILIA);
  return db;
}

// 2026-12-07 es lunes
const LUNES = '2026-12-07';

describe('fechas', () => {
  test('día de semana y lunes', () => {
    expect(diaSemana(LUNES)).toBe(1);
    expect(diaSemana('2026-12-13')).toBe(7);
    expect(lunesDe('2026-12-13')).toBe(LUNES);
  });
  test('validación de días', () => {
    expect(esDia('2026-02-29')).toBe(false);
    expect(esDia('2028-02-29')).toBe(true);
    expect(esDia('2026-13-01')).toBe(false);
  });
  test('aniversario del 29 de febrero cae el 28 en años no bisiestos', () => {
    expect(proximoAniversario('1989-02-29', '2027-01-01')).toBe('2027-02-28');
    expect(proximoAniversario('1989-02-29', '2028-01-01')).toBe('2028-02-29');
  });
  test('hoy usa la zona de la casa', () => {
    // 02:00 UTC del 5/12 todavía es 4/12 en Asunción (UTC-3)
    expect(hoy(new Date('2026-12-05T02:00:00Z'), 'America/Asuncion')).toBe('2026-12-04');
  });
});

describe('tareas', () => {
  test('días de la semana y fecha única', () => {
    const db = base();
    const t = crearTarea(db, { nombre: 'Regar', modo: 'ambos', dias: '36', desde: LUNES }, LUNES);
    expect(tocaEl(t, LUNES)).toBe(false);
    expect(tocaEl(t, '2026-12-09')).toBe(true); // miércoles
    expect(tocaEl(t, '2026-12-12')).toBe(true); // sábado
    expect(tocaEl(t, '2026-11-28')).toBe(false); // antes de 'desde'
    const u = crearTarea(db, { nombre: 'Una vez', modo: 'ambos', fecha: '2026-12-20' }, LUNES);
    expect(tocaEl(u, '2026-12-20')).toBe(true);
    expect(tocaEl(u, '2026-12-21')).toBe(false);
  });

  test('turnos alternan por ocurrencia, no por día', () => {
    const db = base();
    const t = crearTarea(db, { nombre: 'Baño', modo: 'turnos', turno_personas: ['ana', 'beto'], dias: '7', desde: LUNES }, LUNES);
    expect(ocurrenciasAntes(t, '2026-12-13')).toBe(0);
    expect(asignadoA(t, '2026-12-13')).toBe('ana');
    expect(asignadoA(t, '2026-12-20')).toBe('beto');
    expect(asignadoA(t, '2026-12-27')).toBe('ana');
    const d = crearTarea(db, { nombre: 'Basura', modo: 'turnos', turno_personas: ['ana', 'beto'], desde: LUNES }, LUNES);
    expect([0, 1, 2, 3].map((i) => asignadoA(d, sumarDias(LUNES, i)))).toEqual(['ana', 'beto', 'ana', 'beto']);
  });

  test('marcar da estrellitas una sola vez y desmarcar las quita', () => {
    const db = base();
    const t = crearTarea(db, { nombre: 'Platos', modo: 'persona', persona: 'ana', estrellitas: 3, desde: LUNES }, LUNES);
    marcar(db, t.id, LUNES, 'ana');
    marcar(db, t.id, LUNES, 'ana');
    expect(saldo(db, 'ana')).toBe(3);
    expect(tareasDelDia(db, LUNES)[0]!.hecha?.persona).toBe('ana');
    desmarcar(db, t.id, LUNES);
    expect(saldo(db, 'ana')).toBe(0);
    expect(tareasDelDia(db, LUNES)[0]!.hecha).toBeNull();
  });

  test('no se puede marcar un día que no corresponde', () => {
    const db = base();
    const t = crearTarea(db, { nombre: 'Sábado', modo: 'ambos', dias: '6', desde: LUNES }, LUNES);
    expect(() => marcar(db, t.id, LUNES, 'ana')).toThrow('no corresponde');
  });

  test('validaciones', () => {
    const db = base();
    expect(() => crearTarea(db, { nombre: ' ', modo: 'ambos' }, LUNES)).toThrow('nombre');
    expect(() => crearTarea(db, { nombre: 'x', modo: 'turnos', turno_personas: ['ana'] }, LUNES)).toThrow('dos personas');
    expect(() => crearTarea(db, { nombre: 'x', modo: 'persona', persona: 'nadie' }, LUNES)).toThrow();
    expect(() => crearTarea(db, { nombre: 'x', modo: 'ambos', dias: '' }, LUNES)).toThrow('al menos un día');
  });

  test('racha cuenta días completos y hoy solo si está completo', () => {
    const db = base();
    const t = crearTarea(db, { nombre: 'Cama', modo: 'persona', persona: 'beto', desde: LUNES }, LUNES);
    const mie = '2026-12-09';
    marcar(db, t.id, LUNES, 'beto');
    marcar(db, t.id, '2026-12-08', 'beto');
    expect(racha(db, 'beto', mie)).toBe(2);
    marcar(db, t.id, mie, 'beto');
    expect(racha(db, 'beto', mie)).toBe(3);
  });
});

describe('premios', () => {
  test('canje: reserva, aprueba la otra persona y descuenta', () => {
    const db = base();
    const premio = db.query<{ id: string }, []>('SELECT id FROM premios').get()!.id;
    const t = crearTarea(db, { nombre: 'Platos', modo: 'persona', persona: 'ana', estrellitas: 6, desde: LUNES }, LUNES);
    expect(() => pedirCanje(db, premio, 'ana')).toThrow('Te faltan 5');
    marcar(db, t.id, LUNES, 'ana');
    const c = pedirCanje(db, premio, 'ana');
    expect(reservado(db, 'ana')).toBe(5);
    expect(() => pedirCanje(db, premio, 'ana')).toThrow('Te faltan');
    expect(() => decidirCanje(db, c, 'ana', true)).toThrow('otra persona');
    decidirCanje(db, c, 'beto', true);
    expect(saldo(db, 'ana')).toBe(1);
    expect(reservado(db, 'ana')).toBe(0);
    expect(() => decidirCanje(db, c, 'beto', true)).toThrow('ya se decidió');
  });
});

describe('calendario', () => {
  test('cumples de personas se proyectan y cuentan', () => {
    const db = base();
    const evs = eventosEntre(db, LUNES, '2026-12-13');
    expect(evs.some((e) => e.titulo === 'Cumple de Ana' && e.dia === '2026-12-10')).toBe(true);
    const cuentas = cuentasRegresivas(db, LUNES);
    expect(cuentas[0]).toMatchObject({ titulo: 'Cumple de Ana', faltan: 3 });
    expect(cuentas.some((c) => c.titulo === 'Navidad' && c.faltan === 18)).toBe(true);
  });
  test('feriados de Paraguay, incluida Semana Santa', () => {
    expect(pascua(2027)).toBe('2027-03-28');
    const db = base();
    const evs = eventosEntre(db, '2027-03-20', '2027-03-31');
    expect(evs.filter((e) => e.tipo === 'feriado').map((e) => e.titulo)).toEqual(['Jueves Santo', 'Viernes Santo']);
  });
  test('eventos anuales no aparecen antes de su fecha original', () => {
    const db = base();
    crearEvento(db, { titulo: 'Aniversario', dia: '2027-01-15', anual: true });
    expect(eventosEntre(db, '2026-01-01', '2026-12-31').some((e) => e.titulo === 'Aniversario')).toBe(false);
    expect(eventosEntre(db, '2028-01-01', '2028-01-31').some((e) => e.titulo === 'Aniversario')).toBe(true);
  });
  test('validación de evento', () => {
    const db = base();
    expect(() => crearEvento(db, { titulo: 'x', dia: '2026-02-30' })).toThrow('Fecha');
    expect(() => crearEvento(db, { titulo: 'x', dia: LUNES, hora: '25:00' })).toThrow('Hora');
  });
});

describe('compras', () => {
  test('secciones sugeridas y sin duplicados', () => {
    expect(adivinarSeccion('Pañales RN')).toBe('Bebé');
    expect(adivinarSeccion('Mandioca')).toBe('Verdulería');
    expect(adivinarSeccion('Yerba')).toBe('Almacén');
    const db = base();
    const a = agregarCompra(db, 'Leche');
    expect(agregarCompra(db, 'leche')).toBe(a);
    expect(listarCompras(db)).toHaveLength(1);
  });
});

describe('cena e ingredientes', () => {
  test('ingredientes limpios, a la lista sin duplicar, platos recientes', () => {
    const db = base();
    expect(limpiarIngredientes('Pollo, gallina ,, fideos;Pollo')).toEqual(['Pollo', 'gallina', 'fideos']);
    agregarCompra(db, 'fideos');
    guardarCena(db, '2026-12-04', 'Vori vori', 'ana', 'harina de maíz, queso Paraguay, gallina, fideos');
    expect(cenasEntre(db, '2026-12-04', '2026-12-04')[0]!.ingredientes).toHaveLength(4);
    expect(ingredientesALista(db, '2026-12-04')).toBe(3);
    expect(listarCompras(db).find((c) => c.nombre === 'queso Paraguay')?.seccion).toBe('Lácteos');
    guardarCena(db, '2026-12-11', 'vori vori', null, []);
    guardarCena(db, '2026-12-05', 'Asado', null, []);
    expect(platosRecientes(db).map((p) => p.plato)).toEqual(['vori vori', 'Asado']);
    expect(() => ingredientesALista(db, '2026-12-05')).toThrow('no tiene ingredientes');
  });
  test('limpiar comprados', () => {
    const db = base();
    const a = agregarCompra(db, 'Leche');
    agregarCompra(db, 'Pan');
    marcarCompra(db, a, true);
    expect(limpiarComprados(db)).toBe(1);
    expect(listarCompras(db).map((c) => c.nombre)).toEqual(['Pan']);
  });
});

describe('red', () => {
  test('solo IPs locales', () => {
    expect(esIpLocal('127.0.0.1')).toBe(true);
    expect(esIpLocal('::ffff:192.168.100.20')).toBe(true);
    expect(esIpLocal('172.20.1.1')).toBe(true);
    expect(esIpLocal('8.8.8.8')).toBe(false);
    expect(esIpLocal('172.32.0.1')).toBe(false);
  });
});
