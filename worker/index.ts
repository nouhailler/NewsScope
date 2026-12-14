/**
 * Point d'entrée Cloudflare Workers (`npx wrangler deploy`).
 *
 * Sert les fichiers statiques de `dist/` (binding ASSETS, repli SPA) et la route /api/gdelt en
 * réutilisant le gestionnaire de la fonction Cloudflare Pages (`functions/api/gdelt.ts`) :
 * même validation, même cache Edge, même mode relais (GDELT_RELAY_URL / GDELT_RELAY_TOKEN).
 */

import { onRequestGet, onRequestOptions } from '../functions/api/gdelt';
import { PROXY_CORS_HEADERS } from '../shared/gdeltProxy';

export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GDELT_RELAY_URL?: string;
  GDELT_RELAY_TOKEN?: string;
}

function jsonError(status: number, error: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      ...PROXY_CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Proxy-Engine': 'cloudflare-worker',
      ...extra,
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/gdelt') {
      if (request.method === 'OPTIONS') return onRequestOptions();
      if (request.method === 'GET') return onRequestGet({ request, env });
      return jsonError(405, 'Méthode non autorisée', { Allow: 'GET, OPTIONS' });
    }
    if (pathname.startsWith('/api/')) {
      return jsonError(404, 'Route API introuvable');
    }
    return env.ASSETS.fetch(request);
  },
};
