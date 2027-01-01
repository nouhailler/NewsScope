import type { Dispatch, SourceStatus } from '../types';
import { NewsError } from './newsError';
import { FEEDS, hashId, type FeedSource, type NewsItem, type NewsResponse, type SingleFeedResponse } from '../../shared/feeds';

export const NEWS_API_URL = '/api/news';
export const FEED_API_URL = '/api/feed';
/** Flux personnels lus en même temps */
const CUSTOM_CONCURRENCY = 6;
export const CLIENT_TIMEOUT_MS = 20000;

export interface NewsResult {
  dispatches: Dispatch[];
  sources: SourceStatus[];
  fetchedAt: string;
}

export function toDispatch(item: NewsItem, fetchedAt: string): Dispatch {
  return {
    id: item.id,
    title: item.title,
    summary: item.summary,
    url: item.url,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    site: item.site,
    lang: item.lang,
    publishedAt: item.publishedAt,
    image: item.image,
    provenance: 'live',
    fetchedAt,
  };
}

function networkError(reason: string): NewsError {
  return new NewsError({
    kind: 'network',
    message: 'Connexion impossible.',
    explanation: 'Votre appareil n’arrive pas à joindre le serveur de NewsScope. Vérifiez votre accès à internet.',
    technical: `GET ${NEWS_API_URL} → ${reason}`,
  });
}

/** Récupère les articles agrégés par le serveur. Lève une erreur lisible si rien n'est disponible. */
export async function fetchNews(
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {}
): Promise<NewsResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);

  try {
    let res: Response;
    try {
      res = await fetchFn(NEWS_API_URL, { signal: controller.signal, headers: { Accept: 'application/json' } });
    } catch (err) {
      if (options.signal?.aborted) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new NewsError({
          kind: 'timeout',
          message: 'Le serveur n’a pas répondu à temps.',
          explanation: `Le serveur de NewsScope n’a rien renvoyé en ${CLIENT_TIMEOUT_MS / 1000} secondes : il est surchargé, ou votre connexion est très lente.`,
          technical: `GET ${NEWS_API_URL} → aucune réponse après ${CLIENT_TIMEOUT_MS / 1000} s`,
        });
      }
      throw networkError(err instanceof Error ? err.message : String(err));
    }

    let data: (Partial<NewsResponse> & { offline?: boolean }) | null = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!data || !Array.isArray(data.items)) {
      // Réponse de remplacement du service worker (public/sw.js) quand le réseau est coupé
      if (data?.offline) throw networkError('réseau injoignable (service worker)');
      const technical = `GET ${NEWS_API_URL} → HTTP ${res.status}, ${res.headers.get('content-type') ?? 'type inconnu'} (JSON attendu)`;
      // Une page web en HTTP 200, ou un 404 : le site est servi sans sa partie serveur
      if (res.ok || res.status === 404) {
        throw new NewsError({
          kind: 'missing',
          message: 'Le service d’actualités est introuvable à cette adresse.',
          explanation:
            'L’application s’affiche, mais la partie du site qui va chercher les articles n’est pas installée ici ou ne répond pas correctement. Votre connexion et les journaux ne sont pas en cause.',
          technical,
        });
      }
      throw new NewsError({
        kind: 'server',
        message: `Le serveur est en erreur (HTTP ${res.status}).`,
        explanation: 'Le serveur de NewsScope a répondu par une erreur au lieu des articles. Votre connexion fonctionne.',
        technical,
      });
    }
    const sources = Array.isArray(data.sources) ? data.sources : [];
    if (!res.ok && data.items.length === 0) {
      throw new NewsError({
        kind: 'sources',
        message: 'Aucune source n’a répondu.',
        explanation:
          'Le serveur de NewsScope fonctionne, mais aucun des journaux ne lui a envoyé ses articles. Votre connexion n’est pas en cause.',
        technical: `GET ${NEWS_API_URL} → HTTP ${res.status}`,
        sources: sources.filter((s) => !s.ok),
      });
    }
    const fetchedAt = data.fetchedAt || new Date().toISOString();
    return { dispatches: data.items.map((i) => toDispatch(i, fetchedAt)), sources, fetchedAt };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

async function getFeedJson(
  url: string,
  fetchFn: typeof fetch,
  signal: AbortSignal | undefined
): Promise<SingleFeedResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    let res: Response;
    try {
      res = await fetchFn(`${FEED_API_URL}?url=${encodeURIComponent(url)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof Error && err.name === 'AbortError') throw new Error('délai dépassé');
      throw new Error('connexion impossible');
    }
    let data: (Partial<SingleFeedResponse> & { error?: string }) | null = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok || !data || !Array.isArray(data.items)) {
      throw new Error(data?.error || (res.status === 404 ? 'service /api/feed introuvable' : `HTTP ${res.status}`));
    }
    return data as SingleFeedResponse;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Vérifie une adresse avant de l'ajouter : renvoie le flux trouvé (titre, langue, adresse réelle). */
export async function previewFeed(
  url: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {}
): Promise<SingleFeedResponse> {
  return getFeedJson(url, options.fetchFn ?? fetch, options.signal);
}

/** Articles d'un flux personnel, rattachés à ce flux (identifiant, nom et langue choisis par l'utilisateur) */
export async function fetchCustomFeed(
  feed: FeedSource,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {}
): Promise<{ dispatches: Dispatch[]; status: SourceStatus }> {
  try {
    const data = await getFeedJson(feed.url, options.fetchFn ?? fetch, options.signal);
    const fetchedAt = data.fetchedAt || new Date().toISOString();
    const dispatches = data.items.map((i) =>
      toDispatch(
        { ...i, id: `${feed.id}-${hashId(i.url)}`, sourceId: feed.id, sourceName: feed.name, site: feed.site, lang: feed.lang },
        fetchedAt
      )
    );
    return { dispatches, status: { id: feed.id, name: feed.name, ok: true, count: dispatches.length } };
  } catch (err) {
    if (options.signal?.aborted) throw err;
    const error = err instanceof Error ? err.message : String(err);
    return { dispatches: [], status: { id: feed.id, name: feed.name, ok: false, count: 0, error } };
  }
}

/**
 * Sources par défaut (/api/news) et flux personnels (/api/feed), en parallèle.
 * Échoue seulement si rien n'est disponible.
 */
export async function fetchAllNews(
  customFeeds: FeedSource[],
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {}
): Promise<NewsResult> {
  const customResults: { dispatches: Dispatch[]; status: SourceStatus }[] = new Array(customFeeds.length);
  let next = 0;
  const worker = async () => {
    while (next < customFeeds.length) {
      const i = next++;
      customResults[i] = await fetchCustomFeed(customFeeds[i], options);
    }
  };
  const [main, custom] = await Promise.allSettled([
    fetchNews(options),
    Promise.all(Array.from({ length: Math.min(CUSTOM_CONCURRENCY, customFeeds.length) }, worker)),
  ]);
  if (custom.status === 'rejected') throw custom.reason;

  const customDispatches = customResults.flatMap((r) => r.dispatches);
  const customStatuses = customResults.map((r) => r.status);
  if (main.status === 'rejected') {
    if (customDispatches.length === 0) {
      const reason = main.reason;
      if (!(reason instanceof NewsError) || customStatuses.length === 0) throw reason;
      const { kind, message, explanation, technical } = reason;
      throw new NewsError({ kind, message, explanation, technical, sources: [...reason.sources, ...customStatuses.filter((s) => !s.ok)] });
    }
    const error = main.reason instanceof Error ? main.reason.message : String(main.reason);
    const defaults = FEEDS.map((f) => ({ id: f.id, name: f.name, ok: false, count: 0, error }));
    return {
      dispatches: sortByDate(customDispatches),
      sources: [...defaults, ...customStatuses],
      fetchedAt: new Date().toISOString(),
    };
  }
  const seen = new Set(main.value.dispatches.map((d) => d.id));
  const merged = [...main.value.dispatches, ...customDispatches.filter((d) => !seen.has(d.id))];
  return { dispatches: sortByDate(merged), sources: [...main.value.sources, ...customStatuses], fetchedAt: main.value.fetchedAt };
}

function sortByDate(items: Dispatch[]): Dispatch[] {
  return items.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
}
