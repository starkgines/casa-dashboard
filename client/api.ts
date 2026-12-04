export type Persona = { id: string; nombre: string; color: string; nacimiento: string | null; rol: string; saldo: number; racha: number };
export type Momento = 'manana' | 'tarde' | 'noche' | 'cualquiera';
export type TareaDelDia = {
  id: string; nombre: string; icono: string; modo: 'persona' | 'ambos' | 'turnos'; momento: Momento;
  estrellitas: number; asignado: string | null; turno: boolean; hecha: { persona: string; cuando: string } | null;
};
export type Evento = {
  id: string; titulo: string; dia: string; dia_fin: string | null; hora: string | null; hora_fin: string | null; quien: string;
  tipo: 'evento' | 'cumple' | 'viaje' | 'feriado'; anual: boolean; cuenta_regresiva: boolean;
  origen: 'local' | 'google' | 'ical' | 'sistema'; serie: boolean;
};
export type EstadoGoogle = {
  configurado: boolean; conectado: boolean; cuenta: string | null; calendario: { id: string; nombre: string } | null;
  ultimaSincronizacion: string | null; error: string | null; redireccion: string;
};
/** ¿El evento ocupa ese día? (contempla eventos de varios días) */
export const ocupa = (e: Evento, dia: string) => e.dia <= dia && (e.dia_fin ?? e.dia) >= dia;
export type Cuenta = { titulo: string; dia: string; faltan: number; tipo: Evento['tipo']; quien: string };
export type Inicio = {
  casa: string; moneda: string; diario: string; hoy: string; hora: number;
  personas: Persona[];
  semana: { desde: string; hasta: string; eventos: Evento[] };
  tareas: TareaDelDia[];
  cenas: Cena[];
  nota: { id: string; texto: string; autor: string | null; creada: string } | null;
  cuentas: Cuenta[];
  musica: { nombre: string; youtube: string }[];
};
export type Clima = {
  lugar: string; temperatura: number; sensacion: number; texto: string; icono: string; esDeDia: boolean;
  maxima: number; minima: number; lluvia: number;
  proximos: { dia: string; maxima: number; minima: number; icono: string; texto: string }[];
};
export type DiaTareas = {
  dia: string; tareas: TareaDelDia[]; personas: Persona[];
  semana: { dia: string; total: number; hechas: number }[];
};
export type Premio = { id: string; nombre: string; icono: string; costo: number };
export type Premios = {
  premios: Premio[];
  pendientes: { id: string; persona: string; pedido: string; nombre: string; icono: string; costo: number }[];
  personas: (Persona & { reservado: number; movimientos: { cantidad: number; motivo: string; cuando: string; dia: string | null }[] })[];
};

export class ErrorApi extends Error {}

async function pedir<T>(metodo: string, camino: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(camino, {
    method: metodo,
    headers: cuerpo !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new ErrorApi(j.error || `Error ${r.status}`);
  return j;
}

export const api = {
  get: <T,>(c: string) => pedir<T>('GET', c),
  post: <T,>(c: string, b: unknown = {}) => pedir<T>('POST', c, b),
  put: <T,>(c: string, b: unknown = {}) => pedir<T>('PUT', c, b),
  patch: <T,>(c: string, b: unknown = {}) => pedir<T>('PATCH', c, b),
  del: <T,>(c: string) => pedir<T>('DELETE', c),
};
export type EstadoIcal = { conectado: boolean; nombre: string | null; direccion: string | null; ultimaSincronizacion: string | null; error: string | null };
export type Cena = { dia: string; plato: string; cocina: string | null; ingredientes: string[] };
export type Compra = { id: string; nombre: string; cantidad: string; seccion: string; comprado: string | null; creado: string };
