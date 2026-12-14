/**
 * Cœur de proxy GDELT avec cache mémoire, file d'attente anti-rafale et fusion des requêtes identiques.
 * Indépendant du framework : utilisé par le serveur Express (`server.ts`) et le serveur de dev Vite.
 *
 * Contrairement à la V2, une requête arrivant pendant le délai minimal de 5 s n'est plus rejetée
 * en 429 : elle est mise en file et partira dès que le créneau GDELT est libre (dans la limite de maxWaitMs).
 */

import { buildValidatedGdeltTargetUrl, PROXY_CORS_HEADERS } from './gdeltProxy';
import { fetchGdeltUpstream } from './gdeltUpstream';

export interface ProxyResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface GdeltProxyCoreOptions {
  minIntervalMs?: number;
  cacheTtlMs?: number;
  maxWaitMs?: number;
  engine?: string;
  userAgent?: string;
}

export interface GdeltProxyCore {
  handle(params: Record<string, unknown> | URLSearchParams): Promise<ProxyResponse>;
  reset(overrides?: Partial<Pick<GdeltProxyCoreOptions, 'minIntervalMs' | 'maxWaitMs'>>): void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createGdeltProxyCore(options: GdeltProxyCoreOptions = {}): GdeltProxyCore {
  let minIntervalMs = options.minIntervalMs ?? 5000;
  let maxWaitMs = options.maxWaitMs ?? 15000;
  const cacheTtlMs = options.cacheTtlMs ?? 60000;
  const engine = options.engine ?? 'node-express';

  const cache = new Map<string, { body: string; timestamp: number }>();
  const inFlight = new Map<string, Promise<ProxyResponse>>();
  let nextSlotMs = 0;

  const baseHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
    ...PROXY_CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'X-Proxy-Engine': engine,
    ...extra,
  });

  async function fetchFresh(targetUrl: string, cacheKey: string): Promise<ProxyResponse> {
    const now = Date.now();
    const waitMs = Math.max(0, nextSlotMs - now);
    if (waitMs > maxWaitMs) {
      const retrySecs = Math.max(1, Math.ceil(waitMs / 1000));
      return {
        status: 429,
        headers: baseHeaders({
          'Retry-After': String(retrySecs),
          'X-Cache-Status': 'BYPASS',
          'Cache-Control': 'no-store',
        }),
        body: JSON.stringify({
          error: 'File d’attente proxy saturée',
          message: `Trop de requêtes en attente vers GDELT. Réessayez dans ${retrySecs} s.`,
        }),
      };
    }
    nextSlotMs = Math.max(now, nextSlotMs) + minIntervalMs;
    if (waitMs > 0) await sleep(waitMs);

    const upstream = await fetchGdeltUpstream(targetUrl, {
      userAgent: options.userAgent ?? 'NewsScope-Node-Proxy/2.1',
    });

    if (upstream.status === 429) {
      // GDELT nous a limités : repousse le prochain créneau d'autant
      const retryMs = (Number(upstream.retryAfter) || 5) * 1000;
      nextSlotMs = Math.max(nextSlotMs, Date.now() + retryMs);
    }
    if (upstream.cacheable) {
      cache.set(cacheKey, { body: upstream.body, timestamp: Date.now() });
    }

    const extra: Record<string, string> = {
      'X-Cache-Status': 'MISS',
      'Cache-Control': upstream.cacheable ? 'public, max-age=60, s-maxage=300' : 'no-store',
    };
    if (upstream.retryAfter) extra['Retry-After'] = upstream.retryAfter;
    return { status: upstream.status, headers: baseHeaders(extra), body: upstream.body };
  }

  return {
    async handle(params) {
      const validation = buildValidatedGdeltTargetUrl(params);
      if (!validation.ok) {
        return {
          status: validation.status,
          headers: baseHeaders({ 'Cache-Control': 'no-store' }),
          body: JSON.stringify({ error: validation.error }),
        };
      }

      const cached = cache.get(validation.cacheKey);
      if (cached && Date.now() - cached.timestamp < cacheTtlMs) {
        return {
          status: 200,
          headers: baseHeaders({
            'X-Cache-Status': 'HIT',
            'Cache-Control': 'public, max-age=60, s-maxage=300',
          }),
          body: cached.body,
        };
      }

      const pending = inFlight.get(validation.cacheKey);
      if (pending) return pending;

      const promise = fetchFresh(validation.targetUrl, validation.cacheKey).finally(() => {
        inFlight.delete(validation.cacheKey);
      });
      inFlight.set(validation.cacheKey, promise);
      return promise;
    },
    reset(overrides = {}) {
      cache.clear();
      inFlight.clear();
      nextSlotMs = 0;
      if (overrides.minIntervalMs !== undefined) minIntervalMs = overrides.minIntervalMs;
      if (overrides.maxWaitMs !== undefined) maxWaitMs = overrides.maxWaitMs;
    },
  };
}
