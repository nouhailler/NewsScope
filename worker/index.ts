/**
 * Point d'entrée Cloudflare Workers (`npx wrangler deploy`).
 *
 * - `/api/news` : articles des flux RSS (shared/feeds.ts), gardés 10 minutes dans le cache de Cloudflare
 *   pour ne pas solliciter les sites à chaque visite ;
 * - tout le reste : fichiers de `dist/` (binding ASSETS, repli sur index.html).
 */

import { fetchAllFeeds } from '../shared/feeds';

export const NEWS_CACHE_SECONDS = 600;

export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

async function handleNews(request: Request, ctx?: WorkerContext): Promise<Response> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  // Clé de cache fixe : les paramètres d'URL (ex. ?t=) ne doivent pas contourner le cache
  const cacheKey = new Request(new URL('/api/news', request.url).toString());
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const data = await fetchAllFeeds();
  const anyOk = data.sources.some((s) => s.ok);
  const response = new Response(JSON.stringify(data), {
    status: anyOk ? 200 : 502,
    headers: {
      ...JSON_HEADERS,
      'Cache-Control': anyOk ? `public, max-age=60, s-maxage=${NEWS_CACHE_SECONDS}` : 'no-store',
    },
  });
  if (cache && anyOk) {
    const put = cache.put(cacheKey, response.clone());
    if (ctx) ctx.waitUntil(put);
    else await put;
  }
  return response;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: WorkerContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/news') {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ error: 'Méthode non autorisée' }), {
          status: 405,
          headers: { ...JSON_HEADERS, Allow: 'GET' },
        });
      }
      return handleNews(request, ctx);
    }
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Route API introuvable' }), { status: 404, headers: JSON_HEADERS });
    }
    return env.ASSETS.fetch(request);
  },
};
