import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fetchNews, NEWS_API_URL } from '../src/services/newsService';
import { NewsError, RETRY_DELAYS_MS, retryDelayMs } from '../src/services/newsError';
import { applySourceFilters } from '../src/utils/filterDefaults';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ITEM = {
  id: 'lemonde-abc',
  title: 'Titre',
  summary: 'Chapô',
  url: 'https://www.lemonde.fr/a.html',
  sourceId: 'lemonde',
  sourceName: 'Le Monde',
  site: 'lemonde.fr',
  lang: 'fr',
  publishedAt: '2026-12-14T08:00:00.000Z',
};

describe('Service d’actualités (client)', () => {
  test('convertit les articles reçus en dépêches « live »', async () => {
    let called = '';
    const res = await fetchNews({
      fetchFn: (async (input: RequestInfo | URL) => {
        called = String(input);
        return json(200, { fetchedAt: '2026-12-14T09:00:00.000Z', items: [ITEM], sources: [{ id: 'lemonde', name: 'Le Monde', ok: true, count: 1 }] });
      }) as typeof fetch,
    });
    assert.strictEqual(called, NEWS_API_URL);
    assert.strictEqual(res.dispatches.length, 1);
    assert.strictEqual(res.dispatches[0].provenance, 'live');
    assert.strictEqual(res.dispatches[0].fetchedAt, '2026-12-14T09:00:00.000Z');
    assert.strictEqual(res.sources[0].ok, true);
  });

  test('messages d’erreur lisibles : réseau, route absente, aucune source', async () => {
    await assert.rejects(
      fetchNews({ fetchFn: (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch }),
      /Connexion impossible/
    );
    await assert.rejects(
      fetchNews({ fetchFn: (async () => new Response('<html></html>', { status: 404 })) as typeof fetch }),
      /introuvable/
    );
    await assert.rejects(
      fetchNews({ fetchFn: (async () => json(502, { items: [], sources: [] })) as typeof fetch }),
      /Aucune source/
    );
  });

  const failWith = async (fetchFn: () => Promise<Response>): Promise<NewsError> => {
    try {
      await fetchNews({ fetchFn: fetchFn as typeof fetch });
    } catch (err) {
      assert.ok(err instanceof NewsError);
      return err;
    }
    throw new Error('une erreur était attendue');
  };

  test('page web en HTTP 200 à la place des articles : service absent, aucun essai automatique', async () => {
    const err = await failWith(async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }));
    assert.strictEqual(err.kind, 'missing');
    assert.match(err.technical, /HTTP 200, text\/html/);
    assert.strictEqual(retryDelayMs(err, 1), null);
  });

  test('pannes passagères : type d’erreur, sources en cause et essais de plus en plus espacés', async () => {
    const server = await failWith(async () => new Response('oups', { status: 503 }));
    assert.strictEqual(server.kind, 'server');
    // Réponse de public/sw.js quand le réseau est coupé
    const offline = await failWith(async () => json(503, { error: 'x', offline: true }));
    assert.strictEqual(offline.kind, 'network');
    const sources = await failWith(async () =>
      json(502, { items: [], sources: [{ id: 'rfi', name: 'RFI', ok: false, count: 0, error: 'HTTP 503' }] })
    );
    assert.strictEqual(sources.kind, 'sources');
    assert.deepStrictEqual(sources.sources.map((s) => s.error), ['HTTP 503']);

    assert.deepStrictEqual([1, 2, 3, 4, 5, 12].map((n) => retryDelayMs(server, n)), [...RETRY_DELAYS_MS, 600_000]);
  });

  test('réglages de sources : sources masquées et langue', () => {
    const items = [
      { sourceId: 'lemonde', lang: 'fr' },
      { sourceId: 'bbc', lang: 'en' },
      { sourceId: 'rfi', lang: 'fr' },
    ];
    assert.deepStrictEqual(applySourceFilters(items, { hiddenSources: ['rfi'], language: 'ALL' }).map((i) => i.sourceId), ['lemonde', 'bbc']);
    assert.deepStrictEqual(applySourceFilters(items, { hiddenSources: [], language: 'en' }).map((i) => i.sourceId), ['bbc']);
  });
});
