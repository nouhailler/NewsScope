/**
 * Logique partagée de validation et de construction sécurisée des requêtes proxy GDELT DOC 2.0
 * Utilisée par le serveur Node.js (`server.ts`) et la fonction Cloudflare Pages (`functions/api/gdelt.ts`).
 */

export const GDELT_DOC_API = 'https://api.gdeltproject.org/api/v2/doc/doc';

const ALLOWED_SORTS = new Set(['DateDesc', 'DateAsc', 'ToneDesc', 'ToneAsc', 'HybridRel']);
export const MAX_QUERY_LENGTH = 1500;
const TIMESPAN_REGEX = /^\d+(min|h|d|w|m)$/i;
const DATETIME_14_REGEX = /^\d{14}$/;

export interface ValidatedProxyRequest {
  ok: true;
  targetUrl: string;
  cacheKey: string;
}

export interface InvalidProxyRequest {
  ok: false;
  status: number;
  error: string;
}

export type ProxyValidationResult = ValidatedProxyRequest | InvalidProxyRequest;

/**
 * Valide et normalise les paramètres entrants sans jamais accepter une URL amont arbitraire.
 */
export function buildValidatedGdeltTargetUrl(
  rawParams: Record<string, unknown> | URLSearchParams
): ProxyValidationResult {
  const getParam = (key: string): string => {
    if (rawParams instanceof URLSearchParams) {
      return rawParams.get(key) ?? '';
    }
    const val = rawParams[key];
    if (Array.isArray(val)) return String(val[0] ?? '');
    return val !== undefined && val !== null ? String(val) : '';
  };

  const rawQuery = getParam('query').trim();
  if (!rawQuery) {
    return {
      ok: false,
      status: 400,
      error: 'Paramètre "query" requis pour interroger GDELT DOC 2.0.',
    };
  }
  if (rawQuery.length > MAX_QUERY_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Paramètre "query" trop long (maximum ${MAX_QUERY_LENGTH} caractères).`,
    };
  }

  const rawMax = parseInt(getParam('maxrecords') || '25', 10);
  const maxrecords = Number.isFinite(rawMax) ? Math.min(100, Math.max(1, rawMax)) : 25;

  const rawSort = getParam('sort') || 'DateDesc';
  const sort = ALLOWED_SORTS.has(rawSort) ? rawSort : 'DateDesc';

  const params = new URLSearchParams({
    query: rawQuery,
    mode: 'artlist',
    maxrecords: String(maxrecords),
    format: 'json',
    sort,
  });

  const timespan = getParam('timespan').trim();
  const startdatetime = getParam('startdatetime').trim();
  const enddatetime = getParam('enddatetime').trim();

  if (DATETIME_14_REGEX.test(startdatetime) && DATETIME_14_REGEX.test(enddatetime)) {
    params.set('startdatetime', startdatetime);
    params.set('enddatetime', enddatetime);
  } else if (timespan && TIMESPAN_REGEX.test(timespan)) {
    params.set('timespan', timespan.toLowerCase());
  } else {
    params.set('timespan', '24h');
  }

  const targetUrl = `${GDELT_DOC_API}?${params.toString()}`;
  return {
    ok: true,
    targetUrl,
    cacheKey: targetUrl,
  };
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  const secs = Number(trimmed);
  if (Number.isFinite(secs) && secs >= 0) {
    return Math.round(secs * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

export const PROXY_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Expose-Headers': 'X-Cache-Status, Retry-After, X-Proxy-Engine, X-Upstream',
};
