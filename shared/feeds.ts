/**
 * Agrégation de flux RSS / Atom des médias d'information.
 *
 * Utilisé par le Worker Cloudflare (`worker/index.ts`) et par le serveur de développement Vite.
 * Aucune dépendance : l'analyse XML se fait par expressions régulières, suffisantes pour les formats
 * RSS 2.0, RSS 1.0 (RDF) et Atom publiés par ces sites. Une source en panne n'empêche pas les autres.
 */

export interface FeedSource {
  id: string;
  name: string;
  url: string;
  lang: 'fr' | 'en';
  /** Domaine du site, affiché sur les cartes */
  site: string;
}

/** Sources par défaut : flux publics et gratuits, prévus pour être lus par des applications. */
export const FEEDS: FeedSource[] = [
  { id: 'lemonde', name: 'Le Monde', url: 'https://www.lemonde.fr/rss/une.xml', lang: 'fr', site: 'lemonde.fr' },
  { id: 'franceinfo', name: 'franceinfo', url: 'https://www.francetvinfo.fr/titres.rss', lang: 'fr', site: 'francetvinfo.fr' },
  { id: 'france24', name: 'France 24', url: 'https://www.france24.com/fr/rss', lang: 'fr', site: 'france24.com' },
  { id: 'rfi', name: 'RFI', url: 'https://www.rfi.fr/fr/rss', lang: 'fr', site: 'rfi.fr' },
  { id: 'lefigaro', name: 'Le Figaro', url: 'https://www.lefigaro.fr/rss/figaro_actualites.xml', lang: 'fr', site: 'lefigaro.fr' },
  { id: 'lesechos', name: 'Les Échos', url: 'https://syndication.lesechos.fr/rss/rss_une.xml', lang: 'fr', site: 'lesechos.fr' },
  { id: 'bbc', name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', lang: 'en', site: 'bbc.com' },
  { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/rss', lang: 'en', site: 'theguardian.com' },
  { id: 'aljazeera', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', lang: 'en', site: 'aljazeera.com' },
  { id: 'dw', name: 'DW', url: 'https://rss.dw.com/rdf/rss-en-all', lang: 'en', site: 'dw.com' },
  { id: 'nyt', name: 'New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml', lang: 'en', site: 'nytimes.com' },
];

export interface NewsItem {
  /** Identifiant stable dérivé du lien */
  id: string;
  title: string;
  summary: string;
  url: string;
  sourceId: string;
  sourceName: string;
  site: string;
  lang: 'fr' | 'en';
  /** Date ISO de publication, ou null si le flux n'en donne pas */
  publishedAt: string | null;
  image?: string;
}

export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface NewsResponse {
  fetchedAt: string;
  items: NewsItem[];
  sources: SourceStatus[];
}

export const FEED_TIMEOUT_MS = 8000;
/** Nombre maximal d'articles gardés par source */
export const MAX_ITEMS_PER_FEED = 30;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Texte brut : retire CDATA, balises HTML et entités, puis normalise les espaces */
export function toPlainText(raw: string | undefined): string {
  if (!raw) return '';
  let text = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Certains flux encodent leur HTML en entités : on décode avant de retirer les balises
  text = decodeEntities(text);
  text = text.replace(/<[^>]*>/g, ' ');
  text = decodeEntities(text);
  return text.replace(/\s+/g, ' ').trim();
}

function escapeTag(tag: string): string {
  return tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Contenu du premier élément `<tag>` (préfixes d'espace de noms acceptés tels quels, ex. `dc:date`) */
function tagContent(block: string, tag: string): string | undefined {
  const t = escapeTag(tag);
  const m = block.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i'));
  return m ? m[1] : undefined;
}

/** Valeur d'un attribut du premier élément `<tag ...>` qui le possède */
function tagAttr(block: string, tag: string, attr: string, filter?: (el: string) => boolean): string | undefined {
  const re = new RegExp(`<${escapeTag(tag)}\\b[^>]*>`, 'gi');
  for (const el of block.match(re) ?? []) {
    if (filter && !filter(el)) continue;
    const m = el.match(new RegExp(`\\s${escapeTag(attr)}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
    if (m) return decodeEntities(m[2] ?? m[3] ?? '');
  }
  return undefined;
}

function parseDate(raw: string | undefined): string | null {
  const text = toPlainText(raw);
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function cleanUrl(raw: string | undefined): string | null {
  const text = toPlainText(raw);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    for (const p of [...url.searchParams.keys()]) {
      if (/^(utm_|xtor$|at_|fbclid$|gclid$|cmpid$|ref$)/i.test(p)) url.searchParams.delete(p);
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** Identifiant court et stable (FNV-1a 32 bits) à partir de l'URL */
export function hashId(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function findImage(block: string): string | undefined {
  const candidates = [
    tagAttr(block, 'media:content', 'url', (el) => !/medium\s*=\s*["'](?!image)/i.test(el)),
    tagAttr(block, 'media:thumbnail', 'url'),
    tagAttr(block, 'enclosure', 'url', (el) => /type\s*=\s*["']image\//i.test(el) || !/type\s*=/i.test(el)),
  ];
  const html = decodeEntities(tagContent(block, 'description') ?? tagContent(block, 'content:encoded') ?? '');
  const img = html.match(/<img[^>]+src\s*=\s*["']([^"']+)["']/i);
  if (img) candidates.push(img[1]);
  for (const c of candidates) {
    const url = c ? cleanUrl(c) : null;
    if (url && url.startsWith('https://')) return url;
  }
  return undefined;
}

/** Analyse un document RSS 2.0, RSS 1.0 (RDF) ou Atom */
export function parseFeed(xml: string, source: FeedSource): NewsItem[] {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const items: NewsItem[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const title = toPlainText(tagContent(block, 'title'));
    const url = isAtom
      ? cleanUrl(
          tagAttr(block, 'link', 'href', (el) => !/rel\s*=/i.test(el) || /rel\s*=\s*["']alternate["']/i.test(el))
        )
      : cleanUrl(tagContent(block, 'link')) ??
        cleanUrl(tagAttr(block, 'item', 'rdf:about')) ??
        cleanUrl(tagContent(block, 'guid'));
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);

    const summary = toPlainText(
      tagContent(block, isAtom ? 'summary' : 'description') ?? tagContent(block, 'content')
    ).slice(0, 400);
    const publishedAt = parseDate(
      tagContent(block, 'pubDate') ??
        tagContent(block, 'dc:date') ??
        tagContent(block, 'published') ??
        tagContent(block, 'updated')
    );

    items.push({
      id: `${source.id}-${hashId(url)}`,
      title,
      summary: summary === title ? '' : summary,
      url,
      sourceId: source.id,
      sourceName: source.name,
      site: source.site,
      lang: source.lang,
      publishedAt,
      image: findImage(block),
    });
    if (items.length >= MAX_ITEMS_PER_FEED) break;
  }
  return items;
}

async function fetchFeed(source: FeedSource, fetchFn: typeof fetch, timeoutMs: number): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(source.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'NewsScope/4.0 (lecteur RSS)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(await res.text(), source);
    if (items.length === 0) throw new Error('flux vide ou illisible');
    return items;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new Error(`délai dépassé (${timeoutMs / 1000} s)`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Récupère toutes les sources en parallèle et fusionne les articles, du plus récent au plus ancien */
export async function fetchAllFeeds(
  options: { fetchFn?: typeof fetch; sources?: FeedSource[]; timeoutMs?: number; now?: Date } = {}
): Promise<NewsResponse> {
  const fetchFn = options.fetchFn ?? fetch;
  const sources = options.sources ?? FEEDS;
  const results = await Promise.allSettled(
    sources.map((s) => fetchFeed(s, fetchFn, options.timeoutMs ?? FEED_TIMEOUT_MS))
  );

  const items: NewsItem[] = [];
  const statuses: SourceStatus[] = results.map((r, i) => {
    const s = sources[i];
    if (r.status === 'fulfilled') {
      items.push(...r.value);
      return { id: s.id, name: s.name, ok: true, count: r.value.length };
    }
    const error = r.reason instanceof Error ? r.reason.message : String(r.reason);
    return { id: s.id, name: s.name, ok: false, count: 0, error };
  });

  items.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  return { fetchedAt: (options.now ?? new Date()).toISOString(), items, sources: statuses };
}
