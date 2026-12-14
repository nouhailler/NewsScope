/**
 * Appel amont GDELT DOC 2.0 partagé par tous les proxys (Express, Cloudflare Pages, Vite dev).
 *
 * GDELT a plusieurs comportements non standard qu'il faut absorber côté proxy :
 * - Une requête syntaxiquement refusée renvoie HTTP 200 + un message en texte brut
 *   (ex. « Parentheses may only be used around OR'd statements. »).
 * - La limitation de débit peut aussi arriver en 200 + texte (« Please limit requests to one every 5 seconds »).
 * - Une recherche sans résultat renvoie `{}` (ou un corps vide).
 * - Le JSON contient parfois des caractères de contrôle ou des échappements invalides dans les titres.
 */

export const UPSTREAM_TIMEOUT_MS = 20000;

export interface UpstreamResult {
  status: number;
  /** Corps JSON sérialisé, toujours valide */
  body: string;
  /** true si la réponse peut être mise en cache (succès 200) */
  cacheable: boolean;
  retryAfter?: string;
}

const RATE_LIMIT_TEXT = /limit requests|too many requests|rate limit/i;

/**
 * Tente de réparer le JSON GDELT (caractères de contrôle bruts, échappements invalides).
 * Renvoie null si le texte n'est pas du JSON même après réparation.
 */
export function parseGdeltJson(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return { articles: [] };
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Réparation : supprime les caractères de contrôle et neutralise les antislashs invalides
    const repaired = trimmed
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    try {
      return JSON.parse(repaired);
    } catch {
      return null;
    }
  }
}

function json(status: number, payload: unknown, extra: Partial<UpstreamResult> = {}): UpstreamResult {
  return { status, body: JSON.stringify(payload), cacheable: false, ...extra };
}

export async function fetchGdeltUpstream(
  targetUrl: string,
  options: { fetchFn?: typeof fetch; timeoutMs?: number; userAgent?: string; init?: Record<string, unknown> } = {}
): Promise<UpstreamResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? UPSTREAM_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstream = await fetchFn(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': options.userAgent ?? 'NewsScope-Proxy/2.1',
        Accept: 'application/json, text/plain, */*',
      },
      ...(options.init ?? {}),
    });
    const bodyText = await upstream.text();
    clearTimeout(timeoutId);

    if (upstream.status === 429) {
      return json(
        429,
        {
          error: 'GDELT 429 Too Many Requests',
          message: bodyText.slice(0, 200) || 'Limite de débit GDELT atteinte (1 requête / 5 s).',
        },
        { retryAfter: upstream.headers.get('Retry-After') || '5' }
      );
    }

    if (!upstream.ok) {
      return json(upstream.status >= 500 ? 502 : upstream.status, {
        error: `Erreur amont GDELT HTTP ${upstream.status}`,
        message: upstream.statusText || 'Service GDELT indisponible',
      });
    }

    const parsed = parseGdeltJson(bodyText);
    if (parsed === null) {
      const message = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (RATE_LIMIT_TEXT.test(message)) {
        return json(
          429,
          { error: 'GDELT 429 Too Many Requests', message },
          { retryAfter: '5' }
        );
      }
      if (message && !/^<!doctype|<html/i.test(bodyText.trim())) {
        // Message d'erreur de syntaxe renvoyé en texte brut par GDELT
        return json(400, { error: 'Requête refusée par GDELT', message, gdeltRejected: true });
      }
      return json(502, {
        error: 'Réponse GDELT invalide',
        message: 'Le fournisseur amont n’a pas renvoyé un JSON valide.',
      });
    }

    const normalized =
      parsed && typeof parsed === 'object' && Array.isArray((parsed as { articles?: unknown }).articles)
        ? parsed
        : { articles: [] };
    return { status: 200, body: JSON.stringify(normalized), cacheable: true };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return json(isTimeout ? 504 : 502, {
      error: isTimeout ? 'Gateway Timeout vers GDELT' : 'Bad Gateway vers GDELT',
      message: isTimeout
        ? `GDELT n’a pas répondu dans le délai imparti (${Math.round(timeoutMs / 1000)} s).`
        : 'Impossible d’établir la connexion avec GDELT DOC 2.0.',
    });
  }
}
