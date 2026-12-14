/**
 * Cloudflare Pages Function — Proxy GDELT DOC 2.0 (/api/gdelt)
 *
 * Compatible nativement avec Cloudflare Pages (route automatique `/api/gdelt`).
 * - Valide strictement les paramètres entrants (aucune URL arbitraire acceptée)
 * - Applique un cache Edge de 60s via l'API Cache de Cloudflare (si disponible)
 * - Gère les timeouts (20 s), HTTP 429 (Retry-After), les erreurs texte de GDELT et le JSON amont malformé
 */

import { buildValidatedGdeltTargetUrl, PROXY_CORS_HEADERS } from '../../shared/gdeltProxy';
import { fetchGdeltUpstream } from '../../shared/gdeltUpstream';

interface PagesContext {
  request: Request;
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...PROXY_CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Proxy-Engine': 'cloudflare-pages-function',
      ...extraHeaders,
    },
  });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      ...PROXY_CORS_HEADERS,
      'X-Proxy-Engine': 'cloudflare-pages-function',
    },
  });
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const reqUrl = new URL(context.request.url);
  const validation = buildValidatedGdeltTargetUrl(reqUrl.searchParams);

  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, validation.status, {
      'Cache-Control': 'no-store',
    });
  }

  // Vérification du cache Edge Cloudflare lorsqu'il est disponible
  const cfCaches = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheRequest = new Request(validation.cacheKey, { method: 'GET' });

  if (cfCaches) {
    try {
      const cached = await cfCaches.match(cacheRequest);
      if (cached) {
        const headers = new Headers(cached.headers);
        Object.entries(PROXY_CORS_HEADERS).forEach(([k, v]) => headers.set(k, v));
        headers.set('X-Cache-Status', 'HIT');
        headers.set('X-Proxy-Engine', 'cloudflare-pages-function');
        return new Response(cached.body, {
          status: cached.status,
          headers,
        });
      }
    } catch {
      // Poursuit sans cache en cas d'erreur d'accès Cache API
    }
  }

  const upstream = await fetchGdeltUpstream(validation.targetUrl, {
    userAgent: 'NewsScope-Cloudflare-Pages-Proxy/2.1',
    // Paramètres Cloudflare Edge (ignorés hors runtime Cloudflare)
    init: { cf: { cacheTtl: 60, cacheEverything: true } },
  });

  const extra: Record<string, string> = {
    'X-Cache-Status': 'MISS',
    'Cache-Control': upstream.cacheable ? 'public, max-age=60, s-maxage=300' : 'no-store',
  };
  if (upstream.retryAfter) extra['Retry-After'] = upstream.retryAfter;

  const response = new Response(upstream.body, {
    status: upstream.status,
    headers: {
      ...PROXY_CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Proxy-Engine': 'cloudflare-pages-function',
      ...extra,
    },
  });

  if (upstream.cacheable && cfCaches) {
    try {
      await cfCaches.put(cacheRequest, response.clone());
    } catch {
      // Ignore si la mise en cache échoue
    }
  }

  return response;
}
