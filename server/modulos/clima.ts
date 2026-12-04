import { configClima, type ConfigClima } from '../config.ts';
import { ZONA } from '../lib/fechas.ts';

/** Códigos WMO → descripción en español + ícono simple. */
const WMO: Record<number, [string, string]> = {
  0: ['Despejado', 'sol'],
  1: ['Mayormente despejado', 'sol'],
  2: ['Parcialmente nublado', 'sol-nube'],
  3: ['Nublado', 'nube'],
  45: ['Niebla', 'niebla'],
  48: ['Niebla con escarcha', 'niebla'],
  51: ['Llovizna leve', 'lluvia'],
  53: ['Llovizna', 'lluvia'],
  55: ['Llovizna intensa', 'lluvia'],
  61: ['Lluvia leve', 'lluvia'],
  63: ['Lluvia', 'lluvia'],
  65: ['Lluvia fuerte', 'lluvia'],
  80: ['Chaparrones', 'lluvia'],
  81: ['Chaparrones', 'lluvia'],
  82: ['Chaparrones fuertes', 'lluvia'],
  95: ['Tormenta', 'tormenta'],
  96: ['Tormenta con granizo', 'tormenta'],
  99: ['Tormenta con granizo', 'tormenta'],
};

export function describir(codigo: number): { texto: string; icono: string } {
  const [texto, icono] = WMO[codigo] ?? ['Variable', 'sol-nube'];
  return { texto, icono };
}

export type Clima = {
  lugar: string;
  temperatura: number;
  sensacion: number;
  texto: string;
  icono: string;
  esDeDia: boolean;
  maxima: number;
  minima: number;
  lluvia: number; // % prob. máx de hoy
  proximos: { dia: string; maxima: number; minima: number; icono: string; texto: string }[];
  actualizado: string;
};

let cache: { clave: string; valor: Clima; vence: number } | null = null;
const QUINCE_MIN = 15 * 60_000;

export async function obtenerClima(cfg: ConfigClima = configClima(), fetcher: typeof fetch = fetch): Promise<Clima | null> {
  if (!cfg) return null;
  const clave = `${cfg.lat},${cfg.lon}`;
  if (cache && cache.clave === clave && cache.vence > Date.now()) return cache.valor;
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(cfg.lat),
    longitude: String(cfg.lon),
    current: 'temperature_2m,apparent_temperature,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: ZONA,
    forecast_days: '4',
  }).toString();
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Open-Meteo respondió ${r.status}`);
    const j = (await r.json()) as {
      current: { temperature_2m: number; apparent_temperature: number; weather_code: number; is_day: number };
      daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] };
    };
    const d = describir(j.current.weather_code);
    const valor: Clima = {
      lugar: cfg.nombre,
      temperatura: Math.round(j.current.temperature_2m),
      sensacion: Math.round(j.current.apparent_temperature),
      texto: d.texto,
      icono: d.icono,
      esDeDia: j.current.is_day === 1,
      maxima: Math.round(j.daily.temperature_2m_max[0]!),
      minima: Math.round(j.daily.temperature_2m_min[0]!),
      lluvia: j.daily.precipitation_probability_max[0] ?? 0,
      proximos: j.daily.time.slice(1).map((dia, i) => ({
        dia,
        maxima: Math.round(j.daily.temperature_2m_max[i + 1]!),
        minima: Math.round(j.daily.temperature_2m_min[i + 1]!),
        ...describir(j.daily.weather_code[i + 1]!),
      })),
      actualizado: new Date().toISOString(),
    };
    cache = { clave, valor, vence: Date.now() + QUINCE_MIN };
    return valor;
  } catch (err) {
    console.warn('[clima]', (err as Error).message);
    // Si falla la red, mostrar el último dato conocido aunque esté vencido.
    return cache?.clave === clave ? cache.valor : null;
  }
}

export function limpiarCacheClima(): void {
  cache = null;
}
