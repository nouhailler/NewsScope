import type { Dispatch, SourceStatus } from '../types';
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
        throw new Error('Le serveur n’a pas répondu à temps. Réessayez dans un instant.');
      }
      throw new Error('Connexion impossible. Vérifiez votre accès à internet.');
    }

    let data: Partial<NewsResponse> | null = null;
    try {
      data = (await res.json()) as Partial<NewsResponse>;
    } catch {
      data = null;
    }
    if (!data || !Array.isArray(data.items)) {
      throw new Error(
        res.status === 404
          ? 'Le service d’actualités est introuvable sur ce serveur (/api/news).'
          : `Réponse inattendue du serveur (HTTP ${res.status}).`
      );
    }
    const sources = Array.isArray(data.sources) ? data.sources : [];
    if (!res.ok && data.items.length === 0) {
      throw new Error('Aucune source n’a répondu. Réessayez dans quelques minutes.');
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
    if (customDispatches.length === 0) throw main.reason;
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
