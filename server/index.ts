import index from '../client/index.html';
import { abrirBase } from './db.ts';
import { sembrar } from './seed.ts';
import { atenderApi } from './api.ts';
import { esIpLocal } from './red.ts';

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
    if (url.pathname.startsWith('/api/')) return atenderApi(req, db);
    return new Response('No encontrado', { status: 404 });
  },
});

console.log(`Casa Dashboard escuchando en http://${HOST}:${servidor.port}  (pared: /pared · celular: /celular)`);
