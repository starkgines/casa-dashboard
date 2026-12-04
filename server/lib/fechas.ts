/**
 * Fechas "de la casa": todo se calcula en la zona horaria del hogar
 * (por defecto America/Asuncion) y se representa como 'AAAA-MM-DD'.
 */

export const ZONA = process.env.CASA_ZONA_HORARIA?.trim() || 'America/Asuncion';

export type Dia = string; // 'AAAA-MM-DD'

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

export function esDia(s: unknown): s is Dia {
  if (typeof s !== 'string' || !RE_DIA.test(s)) return false;
  const [a, m, d] = s.split('-').map(Number) as [number, number, number];
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Día actual en la zona de la casa. */
export function hoy(ahora: Date = new Date(), zona = ZONA): Dia {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(ahora);
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return `${v('year')}-${v('month')}-${v('day')}`;
}

/** Hora actual (0-23) en la zona de la casa. */
export function horaLocal(ahora: Date = new Date(), zona = ZONA): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', hourCycle: 'h23' }).format(ahora);
  return Number(h);
}

/** Instante ISO (con zona) → día y hora HH:MM en la zona de la casa. */
export function partesLocales(iso: string, zona = ZONA): { dia: Dia; hora: string } {
  const f = new Date(iso);
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(f);
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return { dia: `${v('year')}-${v('month')}-${v('day')}`, hora: `${v('hour')}:${v('minute')}` };
}

function aUTC(d: Dia): Date {
  const [a, m, dd] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, dd));
}

function deUTC(f: Date): Dia {
  return f.toISOString().slice(0, 10);
}

export function sumarDias(d: Dia, n: number): Dia {
  const f = aUTC(d);
  f.setUTCDate(f.getUTCDate() + n);
  return deUTC(f);
}

/** Días entre a y b (b - a). */
export function diferenciaDias(a: Dia, b: Dia): number {
  return Math.round((aUTC(b).getTime() - aUTC(a).getTime()) / 86_400_000);
}

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
export function diaSemana(d: Dia): number {
  const w = aUTC(d).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Lunes de la semana que contiene a d. */
export function lunesDe(d: Dia): Dia {
  return sumarDias(d, 1 - diaSemana(d));
}

/** Próxima fecha (>= desde) en que cae el aniversario de 'AAAA-MM-DD' o 'MM-DD'. 29/2 cae el 28/2 en años no bisiestos. */
export function proximoAniversario(fecha: string, desde: Dia): Dia {
  const md = fecha.length === 10 ? fecha.slice(5) : fecha;
  const [m, d] = md.split('-').map(Number) as [number, number];
  const anio = Number(desde.slice(0, 4));
  for (const a of [anio, anio + 1]) {
    let dd = d;
    const bisiesto = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
    if (m === 2 && d === 29 && !bisiesto) dd = 28;
    const c = `${a}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    if (c >= desde) return c;
  }
  throw new Error('inalcanzable');
}

export const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;
export const NOMBRES_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const;
