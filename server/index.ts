import index from '../client/index.html';
import { abrirBase } from './db.ts';
import { sembrar } from './seed.ts';
import { atenderApi } from './api.ts';
import { esIpLocal } from './red.ts';
import * as google from './modulos/google.ts';
import * as ical from './modulos/ical.ts';
import { hoy } from './lib/fechas.ts';

const db = abrirBase();
sembrar(db);

const PUERTO = Number(process.env.CASA_PUERTO || 7790);
const HOST = process.env.CASA_HOST?.trim() || '127.0.0.1';
const PERMITIR_EXTERNOS = process.env.CASA_PERMITIR_EXTERNOS === '1';

const servidor = Bun.serve({
  hostname: HOST,
  port: PUERTO,
  development: process.env.NODE_ENV !== 'production' && { hmr: true, console: true },
  routes: {
    '/': index,
    '/pared': index,
    '/pared/*': index,
    '/celular': index,
    '/celular/*': index,
  },
  async fetch(req, server) {
    const ip = server.requestIP(req)?.address ?? '';
    if (!PERMITIR_EXTERNOS && !esIpLocal(ip)) return new Response('Solo red local', { status: 403 });
    const url = new URL(req.url);
    if (url.pathname === '/api/google/volver') {
      // Google vuelve acá si la autorización se hizo en esta misma máquina.
      try {
        await google.completarAutorizacion(db, req.url);
        return new Response(null, { status: 302, headers: { location: '/pared/ajustes?google=ok' } });
      } catch (e) {
        return new Response(null, { status: 302, headers: { location: `/pared/ajustes?google=error&msj=${encodeURIComponent((e as Error).message)}` } });
      }
    }
    if (url.pathname.startsWith('/api/')) return atenderApi(req, db);
    return new Response('No encontrado', { status: 404 });
  },
});

console.log(`Casa Dashboard escuchando en http://${HOST}:${servidor.port}  (pared: /pared · celular: /celular)`);

// Sincronización periódica de calendarios externos (si están conectados).
const sincronizar = () => {
  google.sincronizar(db, hoy()).catch((e) => console.warn('[google]', (e as Error).message));
  ical.sincronizar(db, hoy()).catch((e) => console.warn('[ical]', (e as Error).message));
};
sincronizar();
setInterval(sincronizar, 5 * 60_000);
