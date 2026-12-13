import { Dispatch, FilterState, GdeltConnectionStatus } from '../types';
import { normalizeGdeltArticle, RawGdeltArticle } from './gdeltNormalizer';
import { saveCacheBatchToIndexedDB } from '../utils/indexedDB';
import { parseRetryAfterMs } from '../../shared/gdeltProxy';

export const GDELT_DIRECT_URL = 'https://api.gdeltproject.org/api/v2/doc/doc';
export const GDELT_PROXY_URL = '/api/gdelt';
export const MIN_COOLDOWN_MS = 5000;
export const CLIENT_TIMEOUT_MS = 12000; // Supérieur aux 9.5s du proxy pour recevoir les 504 structurés

let lastFetchTimestamp = 0;
let cooldownUntilTimestamp = 0;
let isRequestInProgress = false;
let latestRequestSeq = 0;

export const TOPIC_QUERY_MAP: Record<string, string> = {
  'Banques Centrales & Taux': '("central bank" OR "ECB" OR "BCE" OR "Fed" OR "interest rate")',
  'Énergie & Pétrole': '(energy OR oil OR OPEC OR crude OR gas)',
  'Tech & IA': '(semiconductor OR "AI" OR nvidia OR ASML OR chip)',
  'Géopolitique & Défense': '(geopolitics OR defense OR NATO OR sanctions)',
  'Climat & RSE': '(climate OR emissions OR COP OR methane)',
  'Fusions & Acquisitions': '(merger OR acquisition OR takeover)',
};

export interface FetchResult {
  success: boolean;
  dispatches: Dispatch[];
  httpStatus: number | null;
  latencyMs: number;
  error: string | null;
  connectionStatus: GdeltConnectionStatus;
  errorCategory?:
    | 'CORS'
    | 'RATE_LIMIT'
    | 'TIMEOUT'
    | 'NOT_FOUND'
    | 'SERVER_ERROR'
    | 'NETWORK'
    | 'PROXY_ERROR'
    | 'INVALID_JSON'
    | 'EMPTY'
    | null;
  rateLimited: boolean;
  retryAfterMs?: number | null;
  totalArticlesCount: number;
  endpointUsed?: string;
  isProxy?: boolean;
  stale?: boolean;
  cacheStatus?: string | null;
}

export interface FetchGdeltOptions {
  signal?: AbortSignal;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  bypassCooldown?: boolean;
}

/**
 * Réinitialise le délai de cooldown (exclusivement pour les environnements de test)
 */
export function resetRateLimitCooldownForTests(): void {
  lastFetchTimestamp = 0;
  cooldownUntilTimestamp = 0;
  isRequestInProgress = false;
  latestRequestSeq = 0;
}

/**
 * Convertit une date "YYYY-MM-DD HH:mm" ou ISO en format GDELT "YYYYMMDDHHMMSS"
 */
export function formatDateToGdelt14(dateStr?: string): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // Accepte "YYYY-MM-DD HH:mm" ou ISO
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const parsed = new Date(normalized.endsWith('Z') ? normalized : `${normalized}Z`);
  if (Number.isNaN(parsed.getTime())) return null;

  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(parsed.getUTCDate()).padStart(2, '0');
  const hh = String(parsed.getUTCHours()).padStart(2, '0');
  const mm = String(parsed.getUTCMinutes()).padStart(2, '0');
  const ss = String(parsed.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}${hh}${mm}${ss}`;
}

/**
 * Construit la requête GDELT DOC 2.0 à partir des filtres actifs.
 * Note : le filtrage `excludeThirdParty` (canonique strict) est appliqué côté client après normalisation du domaine réel.
 */
export function buildGdeltQueryUrl(
  filters?: Partial<FilterState>,
  useProxy = true
): string {
  const baseUrl = useProxy ? GDELT_PROXY_URL : GDELT_DIRECT_URL;
  const domainParts: string[] = [];

  if (filters?.agencies?.reuters ?? true) domainParts.push('domainis:reuters.com');
  if (filters?.agencies?.bloomberg ?? true) domainParts.push('domainis:bloomberg.com');
  if (filters?.agencies?.afp ?? true) domainParts.push('domainis:afp.com');

  const domainQuery = domainParts.length > 0 ? `(${domainParts.join(' OR ')})` : 'domainis:*';
  let fullQuery = domainQuery;

  if (filters?.keyword && filters.keyword.trim().length > 0) {
    const kw = filters.keyword.trim();
    // Si l'utilisateur emploie déjà des opérateurs booléens ou guillemets GDELT, les préserver entre parenthèses
    const hasSyntax = /\b(AND|OR|NOT)\b|"|near:/i.test(kw);
    fullQuery += hasSyntax ? ` AND (${kw})` : ` AND ("${kw}")`;
  } else if (filters?.activeTopics && filters.activeTopics.length > 0) {
    const topicClauses = filters.activeTopics
      .map((t) => TOPIC_QUERY_MAP[t])
      .filter(Boolean);
    if (topicClauses.length > 0 && topicClauses.length < Object.keys(TOPIC_QUERY_MAP).length) {
      fullQuery += ` AND (${topicClauses.join(' OR ')})`;
    }
  }

  if (filters?.language === 'FR') {
    fullQuery += ' sourcelang:french';
  } else if (filters?.language === 'EN') {
    fullQuery += ' sourcelang:english';
  }

  const sort = filters?.sortMode === 'relevance' ? 'ToneDesc' : 'DateDesc';
  const rawLimit = filters?.batchLimit || 25;
  const maxRecords = Math.min(100, Math.max(1, rawLimit));

  const params = new URLSearchParams({
    query: fullQuery,
    mode: 'artlist',
    maxrecords: String(maxRecords),
    format: 'json',
    sort,
  });

  if (filters?.timeWindow === 'manual') {
    const start14 = formatDateToGdelt14(filters.startDate);
    const end14 = formatDateToGdelt14(filters.endDate);
    if (start14 && end14 && start14 <= end14) {
      params.set('startdatetime', start14);
      params.set('enddatetime', end14);
    } else {
      params.set('timespan', '24h');
    }
  } else {
    params.set('timespan', filters?.timeWindow || '24h');
  }

  return `${baseUrl}?${params.toString()}`;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      return reject(err);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createCombinedSignal(externalSignal?: AbortSignal, timeoutMs = CLIENT_TIMEOUT_MS): {
  signal: AbortSignal;
  isTimedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Récupère les dépêches réelles depuis GDELT DOC 2.0 via le proxy (/api/gdelt)
 * avec repli diagnostiqué si 404, backoff exponentiel borné sur erreurs transitoires 502/503/504,
 * respect du Retry-After sur HTTP 429, protection anti-concurrence et détection de réponse obsolète.
 */
export async function fetchLiveGdeltDispatches(
  filters?: Partial<FilterState>,
  customFetch?: typeof fetch,
  options: FetchGdeltOptions = {}
): Promise<FetchResult> {
  const fetchFn = customFetch || (typeof window !== 'undefined' ? window.fetch.bind(window) : fetch);
  const now = Date.now();

  // 1. Verrou anti-concurrence : interdit les requêtes simultanées (hors annulation explicite préalable)
  if (isRequestInProgress) {
    return {
      success: false,
      dispatches: [],
      httpStatus: null,
      latencyMs: 0,
      rateLimited: false,
      connectionStatus: 'rate_limited',
      errorCategory: 'RATE_LIMIT',
      error: 'Une requête vers GDELT est déjà en cours d’exécution. Veuillez patienter.',
      totalArticlesCount: 0,
    };
  }

  // 2. Respect strict de la limitation de débit GDELT (cooldown minimal 5s + Retry-After éventuel)
  const effectiveCooldownEnd = Math.max(
    lastFetchTimestamp > 0 ? lastFetchTimestamp + MIN_COOLDOWN_MS : 0,
    cooldownUntilTimestamp
  );
  if (!options.bypassCooldown && effectiveCooldownEnd > now) {
    const retryAfterMs = effectiveCooldownEnd - now;
    const remainingSecs = Math.max(1, Math.ceil(retryAfterMs / 1000));
    return {
      success: false,
      dispatches: [],
      httpStatus: 429,
      latencyMs: 0,
      rateLimited: true,
      retryAfterMs,
      connectionStatus: 'rate_limited',
      errorCategory: 'RATE_LIMIT',
      error: `Limitation de débit GDELT active : veuillez patienter ${remainingSecs} seconde(s) avant la prochaine requête.`,
      totalArticlesCount: 0,
    };
  }

  const requestSeq = ++latestRequestSeq;
  isRequestInProgress = true;
  lastFetchTimestamp = Date.now();
  const startTime = Date.now();

  const proxyUrl = buildGdeltQueryUrl(filters, true);
  const directUrl = buildGdeltQueryUrl(filters, false);
  const maxRetries = options.maxRetries ?? 1;
  const baseRetryDelayMs = options.baseRetryDelayMs ?? 600;

  try {
    let attempt = 0;
    while (attempt <= maxRetries) {
      if (options.signal?.aborted || requestSeq !== latestRequestSeq) {
        return {
          success: false,
          dispatches: [],
          httpStatus: null,
          latencyMs: Date.now() - startTime,
          rateLimited: false,
          connectionStatus: 'idle',
          errorCategory: 'NETWORK',
          error: 'Requête annulée car obsolète.',
          totalArticlesCount: 0,
          stale: true,
        };
      }

      const { signal, isTimedOut, cleanup } = createCombinedSignal(options.signal, CLIENT_TIMEOUT_MS);
      let res: Response | null = null;
      let endpointUsed = proxyUrl;
      let isProxy = true;
      let proxyFailedWith404OrError = false;
      let directNetworkError: Error | null = null;

      try {
        try {
          const proxyRes = await fetchFn(proxyUrl, {
            signal,
            headers: { Accept: 'application/json' },
          });

          const ct = proxyRes.headers?.get?.('content-type') || '';
          const looksLikeSpaHtmlFallback =
            proxyRes.status === 200 && ct.toLowerCase().includes('text/html');

          if (proxyRes.status === 404 || looksLikeSpaHtmlFallback) {
            proxyFailedWith404OrError = true;
          } else {
            res = proxyRes;
          }
        } catch (proxyErr: any) {
          if (proxyErr?.name === 'AbortError' || signal.aborted) {
            cleanup();
            const latencyMs = Date.now() - startTime;
            if (options.signal?.aborted && !isTimedOut()) {
              return {
                success: false,
                dispatches: [],
                httpStatus: null,
                latencyMs,
                rateLimited: false,
                connectionStatus: 'idle',
                errorCategory: 'NETWORK',
                error: 'Requête annulée.',
                totalArticlesCount: 0,
                stale: true,
                endpointUsed,
                isProxy: true,
              };
            }
            if (attempt < maxRetries) {
              const jitter = Math.floor(Math.random() * 200);
              await sleepWithSignal(baseRetryDelayMs * Math.pow(2, attempt) + jitter, options.signal);
              attempt++;
              continue;
            }
            return {
              success: false,
              dispatches: [],
              httpStatus: null,
              latencyMs,
              rateLimited: false,
              connectionStatus: 'unavailable',
              errorCategory: 'TIMEOUT',
              error: 'Délai d’attente dépassé (Timeout 12s vers GDELT / proxy).',
              totalArticlesCount: 0,
              endpointUsed: proxyUrl,
              isProxy: true,
            };
          }
          proxyFailedWith404OrError = true;
        }

        // Repli direct uniquement si le proxy n'est pas disponible (404 / fallback SPA)
        if (proxyFailedWith404OrError) {
          endpointUsed = directUrl;
          isProxy = false;
          try {
            res = await fetchFn(directUrl, {
              signal,
              headers: { Accept: 'application/json' },
            });
          } catch (directErr: any) {
            directNetworkError = directErr;
          }
        }
      } finally {
        cleanup();
      }

      const latencyMs = Date.now() - startTime;

      if (directNetworkError) {
        if (directNetworkError.name === 'AbortError') {
          if (options.signal?.aborted && !isTimedOut()) {
            return {
              success: false,
              dispatches: [],
              httpStatus: null,
              latencyMs,
              rateLimited: false,
              connectionStatus: 'idle',
              errorCategory: 'NETWORK',
              error: 'Requête annulée.',
              totalArticlesCount: 0,
              stale: true,
              endpointUsed,
              isProxy: false,
            };
          }
          return {
            success: false,
            dispatches: [],
            httpStatus: null,
            latencyMs,
            rateLimited: false,
            connectionStatus: 'unavailable',
            errorCategory: 'TIMEOUT',
            error: 'Délai d’attente dépassé (Timeout vers GDELT direct).',
            totalArticlesCount: 0,
            endpointUsed,
            isProxy: false,
          };
        }

        const isCORS =
          directNetworkError.message?.includes('Failed to fetch') ||
          directNetworkError.name === 'TypeError';
        return {
          success: false,
          dispatches: [],
          httpStatus: null,
          latencyMs,
          rateLimited: false,
          connectionStatus: 'network_error',
          errorCategory: isCORS ? 'CORS' : 'NETWORK',
          error: isCORS
            ? 'Erreur CORS navigateur / Proxy requis : le proxy /api/gdelt est indisponible et GDELT bloque les appels directs cross-origin.'
            : `Erreur de connexion directe : ${directNetworkError.message || 'Hôte GDELT inaccessible'}`,
          totalArticlesCount: 0,
          endpointUsed,
          isProxy: false,
        };
      }

      if (!res) {
        return {
          success: false,
          dispatches: [],
          httpStatus: null,
          latencyMs,
          rateLimited: false,
          connectionStatus: 'network_error',
          errorCategory: 'NETWORK',
          error: 'Échec de connexion : Aucune réponse réseau n’a pu être obtenue.',
          totalArticlesCount: 0,
          endpointUsed,
          isProxy,
        };
      }

      const cacheStatus = res.headers?.get?.('x-cache-status') || null;

      // Gestion explicite du HTTP 429 avec respect de Retry-After (ne jamais relancer automatiquement en rafale)
      if (res.status === 429) {
        const retryAfterMs = parseRetryAfterMs(res.headers?.get?.('Retry-After')) ?? MIN_COOLDOWN_MS;
        cooldownUntilTimestamp = Date.now() + Math.max(MIN_COOLDOWN_MS, retryAfterMs);
        let errDetail = 'Veuillez limiter vos requêtes à 1 toutes les 5 secondes.';
        try {
          const text = await res.text();
          if (text) errDetail = text.slice(0, 180);
        } catch {
          // silence
        }
        return {
          success: false,
          dispatches: [],
          httpStatus: 429,
          latencyMs,
          rateLimited: true,
          retryAfterMs,
          connectionStatus: 'rate_limited',
          errorCategory: 'RATE_LIMIT',
          error: `GDELT 429 (Trop de requêtes) : ${errDetail}`,
          totalArticlesCount: 0,
          endpointUsed,
          isProxy,
          cacheStatus,
        };
      }

      // Erreurs transitoires 502/503/504 -> retry borné avec backoff + jitter
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
        const jitter = Math.floor(Math.random() * 250);
        await sleepWithSignal(baseRetryDelayMs * Math.pow(2, attempt) + jitter, options.signal);
        attempt++;
        continue;
      }

      // Traitement des erreurs HTTP
      if (!res.ok) {
        const is5xx = res.status >= 500 && res.status < 600;
        const isProxyGateway = isProxy && (res.status === 502 || res.status === 504);
        const is404 = res.status === 404;
        return {
          success: false,
          dispatches: [],
          httpStatus: res.status,
          latencyMs,
          rateLimited: false,
          connectionStatus: isProxyGateway ? 'proxy_error' : is5xx ? 'unavailable' : 'network_error',
          errorCategory: isProxyGateway
            ? 'PROXY_ERROR'
            : is404
            ? 'NOT_FOUND'
            : is5xx
            ? 'SERVER_ERROR'
            : 'NETWORK',
          error: isProxyGateway
            ? `Erreur proxy /api/gdelt (HTTP ${res.status}) : GDELT n'a pas répondu à temps ou est temporairement indisponible.`
            : `Erreur HTTP ${res.status}: ${res.statusText || 'Réponse serveur non valide'}`,
          totalArticlesCount: 0,
          endpointUsed,
          isProxy,
          cacheStatus,
        };
      }

      // Lecture et validation JSON
      const rawText = await res.text();
      let data: { articles?: RawGdeltArticle[] };
      try {
        data = JSON.parse(rawText);
      } catch {
        return {
          success: false,
          dispatches: [],
          httpStatus: res.status,
          latencyMs,
          rateLimited: false,
          connectionStatus: isProxy ? 'proxy_error' : 'unavailable',
          errorCategory: 'INVALID_JSON',
          error: 'Réponse GDELT invalide : le serveur n’a pas renvoyé de JSON valide.',
          totalArticlesCount: 0,
          endpointUsed,
          isProxy,
          cacheStatus,
        };
      }

      if (requestSeq !== latestRequestSeq || options.signal?.aborted) {
        return {
          success: false,
          dispatches: [],
          httpStatus: res.status,
          latencyMs,
          rateLimited: false,
          connectionStatus: 'idle',
          errorCategory: 'NETWORK',
          error: 'Réponse ignorée car remplacée par une requête plus récente.',
          totalArticlesCount: 0,
          stale: true,
          endpointUsed,
          isProxy,
        };
      }

      const rawArticles = Array.isArray(data.articles) ? data.articles : [];

      // Déduplication par URL nettoyée stricte (jamais par titre proche) et rejet des URLs invalides
      const seenUrls = new Set<string>();
      const normalized: Dispatch[] = [];

      for (let i = 0; i < rawArticles.length; i++) {
        const item = rawArticles[i];
        const dispatch = normalizeGdeltArticle(item, i);
        if (!dispatch) {
          continue;
        }
        const dedupeKey = dispatch.cleanedUrl || dispatch.canonicalUrl;
        if (!seenUrls.has(dedupeKey)) {
          seenUrls.add(dedupeKey);
          normalized.push(dispatch);
        }
      }

      if (normalized.length > 0) {
        saveCacheBatchToIndexedDB(normalized).catch(console.warn);
      }

      const isEmpty = normalized.length === 0;

      return {
        success: true,
        dispatches: normalized,
        httpStatus: res.status,
        latencyMs,
        rateLimited: false,
        connectionStatus: isEmpty ? 'empty' : 'operational',
        errorCategory: isEmpty ? 'EMPTY' : null,
        error: null,
        totalArticlesCount: normalized.length,
        endpointUsed,
        isProxy,
        cacheStatus,
      };
    }

    return {
      success: false,
      dispatches: [],
      httpStatus: null,
      latencyMs: Date.now() - startTime,
      rateLimited: false,
      connectionStatus: 'unavailable',
      errorCategory: 'SERVER_ERROR',
      error: 'Service GDELT temporairement indisponible après nouvelle tentative.',
      totalArticlesCount: 0,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    const isAbort = err?.name === 'AbortError';
    return {
      success: false,
      dispatches: [],
      httpStatus: null,
      latencyMs,
      rateLimited: false,
      connectionStatus: isAbort ? 'idle' : 'network_error',
      errorCategory: isAbort ? 'TIMEOUT' : 'NETWORK',
      error: isAbort
        ? 'Requête annulée ou expirée.'
        : `Erreur réseau : ${err?.message || 'Impossible de joindre le service GDELT'}`,
      totalArticlesCount: 0,
      stale: isAbort && !!options.signal?.aborted,
      endpointUsed: proxyUrl,
      isProxy: true,
    };
  } finally {
    if (requestSeq === latestRequestSeq) {
      isRequestInProgress = false;
    }
  }
}
