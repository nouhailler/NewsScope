import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  customFeedId,
  detectFeedLang,
  discoverFeedLink,
  FEEDS,
  fetchSingleFeed,
  normalizeFeedUrl,
} from '../shared/feeds';
import { buildOpml, parseOpml } from '../shared/opml';
import { importOpmlEntries, makeCustomFeed, MAX_CUSTOM_FEEDS } from '../src/utils/customFeeds';
import { fetchAllNews, FEED_API_URL, NEWS_API_URL } from '../src/services/newsService';

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Blog &amp; Cie</title><language>en-GB</language>
<item><title>Premier billet</title><link>https://blog.example.org/1</link><pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate></item>
</channel></rss>`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Adresses de flux personnels', () => {
  test('normalisation : https ajouté, feed:// accepté, fragment retiré', () => {
    assert.strictEqual(normalizeFeedUrl('  exemple.fr/rss  '), 'https://exemple.fr/rss');
    assert.strictEqual(normalizeFeedUrl('feed://exemple.fr/rss'), 'https://exemple.fr/rss');
    assert.strictEqual(normalizeFeedUrl('http://exemple.fr/rss#top'), 'http://exemple.fr/rss');
  });

  test('refuse réseau local, autres protocoles, ports exotiques et identifiants', () => {
    for (const bad of [
      '',
      'javascript:alert(1)',
      'ftp://exemple.fr/rss',
      'http://localhost/rss',
      'http://127.0.0.1/rss',
      'http://192.168.1.10/rss',
      'http://10.0.0.1/rss',
      'http://169.254.169.254/latest',
      'http://[::1]/rss',
      'http://intranet/rss',
      'http://nas.local/rss',
      'https://exemple.fr:8080/rss',
      'https://user:pass@exemple.fr/rss',
    ]) {
      assert.strictEqual(normalizeFeedUrl(bad), null, bad);
    }
  });

  test('langue détectée depuis <language> ou xml:lang', () => {
    assert.strictEqual(detectFeedLang(RSS), 'en');
    assert.strictEqual(detectFeedLang('<feed xml:lang="fr-FR"><title>x</title></feed>'), 'fr');
    assert.strictEqual(detectFeedLang('<rss><channel><language>de</language></channel></rss>'), null);
  });

  test('découverte du flux annoncé par une page HTML', () => {
    const html = `<html><head><link rel="stylesheet" href="/a.css">
      <link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml"></head></html>`;
    assert.strictEqual(discoverFeedLink(html, 'https://site.example/blog/'), 'https://site.example/feed.xml');
    assert.strictEqual(discoverFeedLink('<html></html>', 'https://site.example/'), null);
  });
});

describe('fetchSingleFeed', () => {
  test('lit un flux et renvoie titre, site, langue et articles', async () => {
    const data = await fetchSingleFeed('blog.example.org/rss', {
      fetchFn: (async () => new Response(RSS)) as typeof fetch,
    });
    assert.strictEqual(data.url, 'https://blog.example.org/rss');
    assert.strictEqual(data.title, 'Blog & Cie');
    assert.strictEqual(data.site, 'blog.example.org');
    assert.strictEqual(data.lang, 'en');
    assert.strictEqual(data.items.length, 1);
    assert.strictEqual(data.items[0].sourceId, customFeedId('https://blog.example.org/rss'));
  });

  test('page HTML : suit le lien vers le flux', async () => {
    const calls: string[] = [];
    const data = await fetchSingleFeed('https://www.site.example/', {
      fetchFn: (async (input: RequestInfo | URL) => {
        calls.push(String(input));
        if (String(input).endsWith('/rss.xml')) return new Response(RSS);
        return new Response('<html><link rel="alternate" type="application/atom+xml" href="https://www.site.example/rss.xml"></html>');
      }) as typeof fetch,
    });
    assert.deepStrictEqual(calls, ['https://www.site.example/', 'https://www.site.example/rss.xml']);
    assert.strictEqual(data.url, 'https://www.site.example/rss.xml');
    assert.strictEqual(data.site, 'site.example');
  });

  test('erreurs lisibles : adresse refusée, page sans flux, HTTP', async () => {
    await assert.rejects(fetchSingleFeed('http://127.0.0.1/'), /adresse invalide/);
    await assert.rejects(
      fetchSingleFeed('https://site.example/', { fetchFn: (async () => new Response('<html></html>')) as typeof fetch }),
      /aucun flux/
    );
    await assert.rejects(
      fetchSingleFeed('https://site.example/rss', { fetchFn: (async () => new Response('', { status: 404 })) as typeof fetch }),
      /HTTP 404/
    );
  });
});

describe('OPML', () => {
  const OPML = `<?xml version="1.0"?><opml version="1.0"><head><title>Export</title></head><body>
    <outline text="Tech" title="Tech">
      <outline type="rss" text="Le Blog" xmlUrl="https://blog.example.org/rss" htmlUrl="https://blog.example.org"/>
      <outline type="rss" title="Other &amp; Co" text="x" xmlUrl='https://other.example/feed' language="en"/>
    </outline>
    <outline type="rss" text="Doublon" xmlUrl="https://blog.example.org/rss"/>
    <outline type="rss" text="Local" xmlUrl="http://192.168.0.2/rss"/>
  </body></opml>`;

  test('lecture des flux, dossiers compris, sans doublon', () => {
    assert.deepStrictEqual(parseOpml(OPML), [
      { title: 'Le Blog', url: 'https://blog.example.org/rss' },
      { title: 'Other & Co', url: 'https://other.example/feed', lang: 'en' },
      { title: 'Local', url: 'http://192.168.0.2/rss' },
    ]);
    assert.throws(() => parseOpml('<rss></rss>'), /OPML/);
  });

  test('import : doublons, adresses refusées et limite comptés à part', () => {
    const existing = [makeCustomFeed('https://blog.example.org/rss', 'Le Blog', 'fr')!];
    const r = importOpmlEntries(
      [...parseOpml(OPML), { title: 'Le Monde', url: FEEDS[0].url }],
      existing,
      'fr'
    );
    assert.strictEqual(r.added, 1);
    assert.strictEqual(r.duplicates, 2);
    assert.strictEqual(r.invalid, 1);
    assert.strictEqual(r.feeds[1].name, 'Other & Co');
    assert.strictEqual(r.feeds[1].lang, 'en');

    const many = Array.from({ length: MAX_CUSTOM_FEEDS + 3 }, (_, i) => ({ title: '', url: `https://s${i}.example/rss` }));
    const capped = importOpmlEntries(many, [], 'fr');
    assert.strictEqual(capped.feeds.length, MAX_CUSTOM_FEEDS);
    assert.strictEqual(capped.overLimit, 3);
    assert.strictEqual(capped.feeds[0].name, 's0.example');
  });

  test('export puis réimport : mêmes adresses, noms échappés', () => {
    const feeds = [makeCustomFeed('https://a.example/rss?x=1&y=2', 'A <&> B', 'en')!];
    const xml = buildOpml(feeds);
    assert.match(xml, /A &lt;&amp;&gt; B/);
    assert.deepStrictEqual(parseOpml(xml), [{ title: 'A <&> B', url: 'https://a.example/rss?x=1&y=2', lang: 'en' }]);
  });
});

describe('fetchAllNews (client)', () => {
  const feed = makeCustomFeed('https://blog.example.org/rss', 'Mon blog', 'fr')!;
  const item = {
    id: 'x',
    title: 'Billet',
    summary: '',
    url: 'https://blog.example.org/1',
    sourceId: 'x',
    sourceName: 'x',
    site: 'x',
    lang: 'en',
    publishedAt: '2026-12-14T10:00:00.000Z',
  };

  test('fusionne sources par défaut et flux personnels, rattachés au flux choisi', async () => {
    const calls: string[] = [];
    const res = await fetchAllNews([feed], {
      fetchFn: (async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url === NEWS_API_URL) {
          return json(200, {
            fetchedAt: '2026-12-14T11:00:00.000Z',
            items: [{ ...item, id: 'lemonde-1', url: 'https://lemonde.fr/1', sourceId: 'lemonde', publishedAt: '2026-12-14T09:00:00.000Z' }],
            sources: [{ id: 'lemonde', name: 'Le Monde', ok: true, count: 1 }],
          });
        }
        return json(200, { fetchedAt: '2026-12-14T11:00:00.000Z', url: feed.url, title: 'T', site: 's', lang: 'en', items: [item] });
      }) as typeof fetch,
    });
    assert.ok(calls.includes(`${FEED_API_URL}?url=${encodeURIComponent(feed.url)}`));
    assert.deepStrictEqual(res.dispatches.map((d) => d.sourceId), [feed.id, 'lemonde']);
    const mine = res.dispatches[0];
    assert.strictEqual(mine.sourceName, 'Mon blog');
    assert.strictEqual(mine.lang, 'fr');
    assert.ok(mine.id.startsWith(`${feed.id}-`));
    assert.deepStrictEqual(res.sources.map((s) => [s.id, s.ok]), [['lemonde', true], [feed.id, true]]);
  });

  test('flux personnel en panne : signalé sans bloquer ; /api/news en panne : flux personnels quand même', async () => {
    const res = await fetchAllNews([feed], {
      fetchFn: (async (input: RequestInfo | URL) =>
        String(input) === NEWS_API_URL
          ? json(200, { fetchedAt: 'x', items: [], sources: [] })
          : json(502, { error: 'HTTP 404' })) as typeof fetch,
    });
    assert.deepStrictEqual(res.sources, [{ id: feed.id, name: 'Mon blog', ok: false, count: 0, error: 'HTTP 404' }]);

    const degraded = await fetchAllNews([feed], {
      fetchFn: (async (input: RequestInfo | URL) =>
        String(input) === NEWS_API_URL
          ? json(502, { items: [], sources: [] })
          : json(200, { fetchedAt: 'x', url: feed.url, title: 'T', site: 's', lang: 'fr', items: [item] })) as typeof fetch,
    });
    assert.strictEqual(degraded.dispatches.length, 1);
    assert.strictEqual(degraded.sources.filter((s) => !s.ok).length, FEEDS.length);
  });
});
