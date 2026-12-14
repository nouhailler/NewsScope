import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllFeeds, parseFeed, toPlainText, type FeedSource } from '../shared/feeds';

const SRC: FeedSource = { id: 'test', name: 'Test', url: 'https://example.org/rss', lang: 'fr', site: 'example.org' };

const RSS2 = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel><title>Le Journal</title>
  <item>
    <title><![CDATA[Budget 2027 : l’Assemblée adopte le texte]]></title>
    <link>https://example.org/politique/budget.html?utm_source=rss&amp;utm_medium=feed&amp;id=4</link>
    <description><![CDATA[<p>Le vote a eu lieu <b>mardi</b> soir.</p>]]></description>
    <pubDate>Mon, 14 Dec 2026 09:30:00 +0100</pubDate>
    <media:content url="https://img.example.org/budget.jpg" medium="image" width="800"/>
  </item>
  <item>
    <title>Sans date &amp; sans image</title>
    <link>https://example.org/b.html</link>
  </item>
  <item>
    <title>Doublon</title>
    <link>https://example.org/b.html</link>
  </item>
  <item><title>Sans lien</title></item>
</channel></rss>`;

const RDF = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel rdf:about="https://www.dw.com"><title>DW</title></channel>
  <item rdf:about="https://www.dw.com/en/a-1">
    <title>Elections in Germany</title>
    <link>https://www.dw.com/en/a-1?maca=en-rss</link>
    <description>Voters head to the polls.</description>
    <dc:date>2026-12-14T08:00:00Z</dc:date>
  </item>
</rdf:RDF>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom feed</title>
  <entry>
    <title type="html">Climate &lt;em&gt;summit&lt;/em&gt; opens</title>
    <link rel="self" href="https://atom.example/self"/>
    <link rel="alternate" href="https://atom.example/climate"/>
    <summary>Leaders gather in Paris.</summary>
    <updated>2026-12-13T20:00:00Z</updated>
  </entry>
</feed>`;

describe('Lecture des flux RSS / Atom', () => {
  test('RSS 2.0 : CDATA, HTML, entités, image, date, traceurs retirés, doublons et items sans lien ignorés', () => {
    const items = parseFeed(RSS2, SRC);
    assert.strictEqual(items.length, 2);
    const [a, b] = items;
    assert.strictEqual(a.title, 'Budget 2027 : l’Assemblée adopte le texte');
    assert.strictEqual(a.url, 'https://example.org/politique/budget.html?id=4');
    assert.strictEqual(a.summary, 'Le vote a eu lieu mardi soir.');
    assert.strictEqual(a.publishedAt, '2026-12-14T08:30:00.000Z');
    assert.strictEqual(a.image, 'https://img.example.org/budget.jpg');
    assert.strictEqual(a.sourceName, 'Test');
    assert.strictEqual(a.lang, 'fr');
    assert.match(a.id, /^test-/);
    assert.strictEqual(b.title, 'Sans date & sans image');
    assert.strictEqual(b.publishedAt, null);
    assert.strictEqual(b.image, undefined);
  });

  test('RSS 1.0 (RDF) avec dc:date', () => {
    const [item] = parseFeed(RDF, { ...SRC, id: 'dw', lang: 'en' });
    assert.strictEqual(item.title, 'Elections in Germany');
    assert.strictEqual(item.url, 'https://www.dw.com/en/a-1?maca=en-rss');
    assert.strictEqual(item.publishedAt, '2026-12-14T08:00:00.000Z');
  });

  test('Atom : lien « alternate », titre HTML échappé', () => {
    const [item] = parseFeed(ATOM, SRC);
    assert.strictEqual(item.title, 'Climate summit opens');
    assert.strictEqual(item.url, 'https://atom.example/climate');
    assert.strictEqual(item.summary, 'Leaders gather in Paris.');
  });

  test('toPlainText décode les entités numériques et nommées', () => {
    assert.strictEqual(toPlainText('L&#8217;&eacute;t&eacute; &#x2014; 1&nbsp;€'), 'L’été — 1 €');
    assert.strictEqual(toPlainText(undefined), '');
  });

  test('fetchAllFeeds : une source en panne n’empêche pas les autres, tri du plus récent au plus ancien', async () => {
    const sources: FeedSource[] = [
      { ...SRC, id: 'ok', url: 'https://ok.example/rss' },
      { ...SRC, id: 'down', name: 'En panne', url: 'https://down.example/rss' },
      { ...SRC, id: 'html', name: 'Page HTML', url: 'https://html.example/rss' },
      { ...SRC, id: 'rdf', url: 'https://rdf.example/rss' },
    ];
    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('down')) return new Response('nope', { status: 503 });
      if (url.includes('html')) return new Response('<html><body>Bienvenue</body></html>');
      return new Response(url.includes('rdf') ? RDF : RSS2);
    }) as typeof fetch;

    const res = await fetchAllFeeds({ sources, fetchFn, now: new Date('2026-12-14T12:00:00Z') });
    assert.strictEqual(res.fetchedAt, '2026-12-14T12:00:00.000Z');
    assert.deepStrictEqual(
      res.sources.map((s) => [s.id, s.ok, s.count, s.error ?? null]),
      [
        ['ok', true, 2, null],
        ['down', false, 0, 'HTTP 503'],
        ['html', false, 0, 'flux vide ou illisible'],
        ['rdf', true, 1, null],
      ]
    );
    assert.deepStrictEqual(
      res.items.map((i) => i.publishedAt),
      ['2026-12-14T08:30:00.000Z', '2026-12-14T08:00:00.000Z', null]
    );
  });

  test('fetchAllFeeds : délai dépassé signalé par source', async () => {
    const fetchFn = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      })) as typeof fetch;
    const res = await fetchAllFeeds({ sources: [SRC], fetchFn, timeoutMs: 30 });
    assert.strictEqual(res.sources[0].ok, false);
    assert.match(res.sources[0].error ?? '', /délai dépassé/);
    assert.strictEqual(res.items.length, 0);
  });
});
