const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const aFecha = (d: string) => {
  const [a, m, dd] = d.split('-').map(Number) as [number, number, number];
  return new Date(a, m - 1, dd, 12);
};
export const deFecha = (f: Date) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
export const sumar = (d: string, n: number) => {
  const f = aFecha(d);
  f.setDate(f.getDate() + n);
  return deFecha(f);
};

export const nombreDia = (d: string) => DIAS[aFecha(d).getDay()]!;
export const diaCorto = (d: string) => DIAS_CORTOS[aFecha(d).getDay()]!;
export const nombreMes = (m: number) => MESES[m]!;
export const numeroDia = (d: string) => aFecha(d).getDate();
export const fechaLarga = (d: string) => {
  const f = aFecha(d);
  return `${DIAS[f.getDay()]}, ${f.getDate()} de ${MESES[f.getMonth()]}`;
};
export const fechaCorta = (d: string) => {
  const f = aFecha(d);
  return `${f.getDate()} ${MESES[f.getMonth()]!.slice(0, 3)}`;
};
export const hora = (f: Date) => `${f.getHours()}:${String(f.getMinutes()).padStart(2, '0')}`;

export function semanaISO(d: string): number {
  const f = aFecha(d);
  const jueves = new Date(f);
  jueves.setDate(f.getDate() + 3 - ((f.getDay() + 6) % 7));
  const primero = new Date(jueves.getFullYear(), 0, 4, 12);
  return 1 + Math.round(((jueves.getTime() - primero.getTime()) / 86_400_000 - 3 + ((primero.getDay() + 6) % 7)) / 7);
}

export function rangoSemana(desde: string, hasta: string): string {
  const a = aFecha(desde), b = aFecha(hasta);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()}`;
  return `${a.getDate()} ${MESES[a.getMonth()]!.slice(0, 3)} – ${b.getDate()} ${MESES[b.getMonth()]!.slice(0, 3)}`;
}

export function faltanTexto(n: number): string {
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  return String(n);
}

export function haceCuanto(iso: string, ahora = new Date()): string {
  const min = Math.round((ahora.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export const MOMENTO_TEXTO = { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche', cualquiera: 'Cualquier hora' } as const;

/** '1 Estrellita' / '3 Estrellitas' */
export function cantidadMoneda(n: number, moneda: string): string {
  const singular = moneda.endsWith('s') ? moneda.slice(0, -1) : moneda;
  return `${n} ${Math.abs(n) === 1 ? singular : moneda}`;
}
