/**
 * Import et export de listes de flux au format OPML (export standard des lecteurs RSS :
 * Feedly, Inoreader, NetNewsWire, Thunderbird…). Sans dépendance, comme `feeds.ts`.
 */

import { decodeEntities, type FeedSource } from './feeds';

export interface OpmlEntry {
  title: string;
  url: string;
  /** Attribut `language` (non standard, mais écrit par certains lecteurs et par NewsScope) */
  lang?: 'fr' | 'en';
}

function attr(el: string, name: string): string | undefined {
  const m = el.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decodeEntities(m[2] ?? m[3] ?? '').trim() : undefined;
}

/** Extrait les flux (`<outline xmlUrl="…">`, dossiers compris) d'un document OPML */
export function parseOpml(xml: string): OpmlEntry[] {
  if (!/<opml[\s>]/i.test(xml)) throw new Error('Ce fichier n’est pas un fichier OPML.');
  const entries: OpmlEntry[] = [];
  const seen = new Set<string>();
  for (const el of xml.match(/<outline\b[^>]*>/gi) ?? []) {
    const url = attr(el, 'xmlUrl');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const language = (attr(el, 'language') ?? '').toLowerCase();
    const lang = language.startsWith('fr') ? 'fr' : language.startsWith('en') ? 'en' : undefined;
    entries.push({ title: attr(el, 'title') || attr(el, 'text') || '', url, ...(lang ? { lang } : {}) });
  }
  return entries;
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Document OPML 2.0 listant les sources données */
export function buildOpml(sources: FeedSource[], now: Date = new Date()): string {
  const lines = sources.map(
    (s) =>
      `    <outline type="rss" text="${escapeXml(s.name)}" title="${escapeXml(s.name)}" xmlUrl="${escapeXml(s.url)}" htmlUrl="${escapeXml(`https://${s.site}`)}" language="${s.lang}"/>`
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>Sources NewsScope</title>',
    `    <dateCreated>${now.toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>',
    ...lines,
    '  </body>',
    '</opml>',
    '',
  ].join('\n');
}
