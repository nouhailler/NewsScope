/**
 * Cloudflare Pages Function — Proxy GDELT DOC 2.0 (/api/gdelt)
 *
 * Compatible nativement avec Cloudflare Pages (route automatique `/api/gdelt`).
 * - Valide strictement les paramètres entrants (aucune URL arbitraire acceptée)
 * - Applique un cache Edge de 60s via l'API Cache de Cloudflare (si disponible)
 * - Gère les timeouts (9.5s), HTTP 429 (Retry-After) et erreurs réseau JSON cohérentes
 */

import { buildValidatedGdeltTargetUrl, PROXY_CORS_HEADERS } from '../../shared/gdeltProxy';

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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9500);

  try {
    const upstream = await fetch(validation.targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'NewsScope-Cloudflare-Pages-Proxy/2.0',
        Accept: 'application/json, text/plain, */*',
      },
      // Paramètres Cloudflare Edge (ignorés hors runtime Cloudflare)
      ...({ cf: { cacheTtl: 60, cacheEverything: true } } as Record<string, unknown>),
    });

    clearTimeout(timeoutId);
    const bodyText = await upstream.text();

    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get('Retry-After') || '5';
      return jsonResponse(
        {
          error: 'GDELT 429 Too Many Requests',
          message: bodyText.slice(0, 200) || 'Limite de débit GDELT atteinte (1 req / 5s).',
        },
        429,
        {
          'Retry-After': retryAfter,
          'X-Cache-Status': 'MISS',
          'Cache-Control': 'no-store',
        }
      );
    }

    if (!upstream.ok) {
      return jsonResponse(
        {
          error: `Erreur amont GDELT HTTP ${upstream.status}`,
          message: upstream.statusText || 'Service GDELT indisponible',
        },
        upstream.status >= 500 ? 502 : upstream.status,
        {
          'X-Cache-Status': 'MISS',
          'Cache-Control': 'no-store',
        }
      );
    }

    // Valide que la réponse amont est bien du JSON avant de mettre en cache
    try {
      JSON.parse(bodyText);
    } catch {
      return jsonResponse(
        {
          error: 'Réponse GDELT invalide',
          message: 'Le fournisseur amont n’a pas renvoyé un JSON valide.',
        },
        502,
        {
          'X-Cache-Status': 'MISS',
          'Cache-Control': 'no-store',
        }
      );
    }

    const okResponse = new Response(bodyText, {
      status: 200,
      headers: {
        ...PROXY_CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=300',
        'X-Cache-Status': 'MISS',
        'X-Proxy-Engine': 'cloudflare-pages-function',
      },
    });

    if (cfCaches) {
      try {
        await cfCaches.put(cacheRequest, okResponse.clone());
      } catch {
        // Ignore si la mise en cache échoue
      }
    }

    return okResponse;
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout ? 'Gateway Timeout vers GDELT' : 'Bad Gateway vers GDELT',
        message: isTimeout
          ? 'GDELT n’a pas répondu dans le délai imparti (9.5s).'
          : 'Impossible d’établir la connexion avec GDELT DOC 2.0.',
      },
      isTimeout ? 504 : 502,
      {
        'X-Cache-Status': 'MISS',
        'Cache-Control': 'no-store',
      }
    );
  }
}
