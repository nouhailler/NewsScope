/** Flux ajoutés par l'utilisateur (lien RSS ou import OPML), conservés dans localStorage */

import { customFeedId, FEEDS, normalizeFeedUrl, type FeedSource } from '../../shared/feeds';
import type { OpmlEntry } from '../../shared/opml';

const CUSTOM_FEEDS_KEY = 'newsscope_custom_feeds_v1';
/** Nombre maximal de flux personnels (chaque flux est une requête à chaque actualisation) */
export const MAX_CUSTOM_FEEDS = 50;

function isFeed(v: unknown): v is FeedSource {
  const f = v as FeedSource;
  return (
    !!f &&
    typeof f.id === 'string' &&
    typeof f.name === 'string' &&
    typeof f.url === 'string' &&
    typeof f.site === 'string' &&
    (f.lang === 'fr' || f.lang === 'en')
  );
}

export function loadCustomFeeds(): FeedSource[] {
  try {
    const raw = globalThis.localStorage?.getItem(CUSTOM_FEEDS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isFeed).slice(0, MAX_CUSTOM_FEEDS) : [];
  } catch {
    return [];
  }
}

export function saveCustomFeeds(feeds: FeedSource[]): void {
  try {
    globalThis.localStorage?.setItem(CUSTOM_FEEDS_KEY, JSON.stringify(feeds));
  } catch {
    // quota / mode privé : ignoré
  }
}

/** Un flux de même adresse existe-t-il déjà (sources par défaut comprises) ? */
export function isKnownFeedUrl(url: string, custom: FeedSource[]): boolean {
  const norm = normalizeFeedUrl(url);
  if (!norm) return false;
  return [...FEEDS, ...custom].some((f) => normalizeFeedUrl(f.url) === norm);
}

export function makeCustomFeed(url: string, name: string, lang: 'fr' | 'en'): FeedSource | null {
  const norm = normalizeFeedUrl(url);
  if (!norm) return null;
  const site = new URL(norm).hostname.replace(/^(www|feeds?|rss)\./, '');
  return { id: customFeedId(norm), name: name.trim().slice(0, 120) || site, url: norm, lang, site };
}

export interface ImportResult {
  feeds: FeedSource[];
  added: number;
  duplicates: number;
  invalid: number;
  /** Ignorés faute de place (limite MAX_CUSTOM_FEEDS) */
  overLimit: number;
}

/** Ajoute les entrées d'un OPML aux flux personnels, sans doublon */
export function importOpmlEntries(entries: OpmlEntry[], current: FeedSource[], defaultLang: 'fr' | 'en'): ImportResult {
  const feeds = [...current];
  const result: ImportResult = { feeds, added: 0, duplicates: 0, invalid: 0, overLimit: 0 };
  for (const e of entries) {
    const feed = makeCustomFeed(e.url, e.title, e.lang ?? defaultLang);
    if (!feed) result.invalid += 1;
    else if (isKnownFeedUrl(feed.url, feeds)) result.duplicates += 1;
    else if (feeds.length >= MAX_CUSTOM_FEEDS) result.overLimit += 1;
    else {
      feeds.push(feed);
      result.added += 1;
    }
  }
  return result;
}
