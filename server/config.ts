import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ } from './db.ts';

export type ConfigPersona = { nombre: string; color: string; nacimiento?: string | null; rol?: 'adulto' | 'nino' };
export type ConfigTarea = {
  nombre: string; icono?: string; modo: 'persona' | 'ambos' | 'turnos';
  persona?: string; turno?: string[]; dias?: string; momento?: 'manana' | 'tarde' | 'noche' | 'cualquiera'; estrellitas?: number;
};
export type ConfigFamilia = {
  casa: string;
  diario: string;
  moneda: string;
  personas: ConfigPersona[];
  tareas: ConfigTarea[];
  premios: { nombre: string; icono?: string; costo: number }[];
  cumpleanios: { nombre: string; fecha: string }[];
  musica: { nombre: string; youtube: string }[];
};

/**
 * Orden de búsqueda: CASA_FAMILIA → data/familia.local.json (ignorado por git,
 * datos reales) → data/familia.example.json (plantilla pública).
 */
export function rutaFamilia(): string {
  const env = process.env.CASA_FAMILIA?.trim();
  if (env) return env;
  const local = join(RAIZ, 'data', 'familia.local.json');
  return existsSync(local) ? local : join(RAIZ, 'data', 'familia.example.json');
}

export function leerFamilia(ruta = rutaFamilia()): ConfigFamilia {
  const c = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<ConfigFamilia>;
  return {
    casa: c.casa?.trim() || 'Nuestra Casa',
    diario: c.diario?.trim() || 'El Diario de la Casa',
    moneda: c.moneda?.trim() || 'Estrellitas',
    personas: c.personas ?? [],
    tareas: c.tareas ?? [],
    premios: c.premios ?? [],
    cumpleanios: c.cumpleanios ?? [],
    musica: c.musica ?? [],
  };
}

export type ConfigClima = { nombre: string; lat: number; lon: number } | null;

export function configClima(): ConfigClima {
  const lat = Number(process.env.CLIMA_LAT);
  const lon = Number(process.env.CLIMA_LON);
  if (!process.env.CLIMA_LAT || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { nombre: process.env.CLIMA_NOMBRE?.trim() || '', lat, lon };
}
