import type { Dispatch, SourceStatus } from '../types';
import type { NewsItem, NewsResponse } from '../../shared/feeds';

export const NEWS_API_URL = '/api/news';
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
