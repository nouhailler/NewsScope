/**
 * Mode relais : la fonction Cloudflare Pages ne contacte pas GDELT elle-même mais transmet la requête
 * (déjà validée) à un serveur NewsScope (`server.ts`) hébergé sur une machine disposant de sa propre
 * adresse IP. GDELT limite le débit par IP (1 requête / 5 s) ; les IP de sortie de Cloudflare étant
 * partagées avec de nombreux autres sites, elles reçoivent souvent des 429 qui ne sont pas les nôtres.
 *
 * Le relais est protégé par un jeton partagé envoyé dans l'en-tête `RELAY_TOKEN_HEADER`.
 */

import type { UpstreamResult } from './gdeltUpstream';

export const RELAY_TOKEN_HEADER = 'X-NewsScope-Relay-Token';
export const RELAY_TIMEOUT_MS = 25000;

/** Comparaison en temps constant (évite de révéler le jeton par mesure du temps de réponse). */
export function relayTokenMatches(expected: string, provided: string | null | undefined): boolean {
  if (!expected || typeof provided !== 'string') return false;
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(provided);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i % (b.length || 1)] ?? 0);
  return diff === 0;
}

/** Construit l'URL du relais à partir de son adresse de base et de l'URL GDELT déjà validée. */
export function buildRelayUrl(relayBaseUrl: string, validatedTargetUrl: string): string {
  const base = new URL(relayBaseUrl);
  const target = new URL(validatedTargetUrl);
  const url = new URL('/api/gdelt', base);
  url.search = target.search;
  return url.toString();
}

/**
 * Interroge le relais. Le relais renvoie déjà un JSON normalisé (`{ articles }` ou `{ error, message }`)
 * avec le bon code HTTP : on le transmet tel quel.
 */
export async function fetchGdeltViaRelay(
  relayBaseUrl: string,
  token: string,
  validatedTargetUrl: string,
  options: { fetchFn?: typeof fetch; timeoutMs?: number } = {}
): Promise<UpstreamResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? RELAY_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(buildRelayUrl(relayBaseUrl, validatedTargetUrl), {
      signal: controller.signal,
      headers: { Accept: 'application/json', [RELAY_TOKEN_HEADER]: token },
    });
    const text = await res.text();
    clearTimeout(timeoutId);

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (parsed === undefined || parsed === null || typeof parsed !== 'object') {
      return {
        status: 502,
        cacheable: false,
        body: JSON.stringify({
          error: 'Réponse du relais invalide',
          message: `Le relais GDELT a répondu HTTP ${res.status} sans JSON valide.`,
        }),
      };
    }
    if (res.status === 401) {
      return {
        status: 502,
        cacheable: false,
        body: JSON.stringify({
          error: 'Relais GDELT : jeton refusé',
          message: 'GDELT_RELAY_TOKEN ne correspond pas au RELAY_TOKEN du serveur relais.',
        }),
      };
    }
    const result: UpstreamResult = {
      status: res.status,
      body: JSON.stringify(parsed),
      cacheable: res.status === 200,
    };
    if (res.status === 429) result.retryAfter = res.headers.get('Retry-After') || '5';
    return result;
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      status: isTimeout ? 504 : 502,
      cacheable: false,
      body: JSON.stringify({
        error: isTimeout ? 'Gateway Timeout vers le relais GDELT' : 'Bad Gateway vers le relais GDELT',
        message: isTimeout
          ? `Le relais n’a pas répondu dans le délai imparti (${Math.round(timeoutMs / 1000)} s).`
          : 'Impossible de joindre le serveur relais (GDELT_RELAY_URL).',
      }),
    };
  }
}
