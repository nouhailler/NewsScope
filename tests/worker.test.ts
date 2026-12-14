import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type WorkerEnv } from '../worker/index';
import { FEEDS } from '../shared/feeds';

const RSS = (title: string) =>
  `<rss><channel><item><title>${title}</title><link>https://site.example/${encodeURIComponent(title)}</link><pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;

const assetsCalls: string[] = [];
const env: WorkerEnv = {
  ASSETS: {
    async fetch(request: Request) {
      assetsCalls.push(new URL(request.url).pathname);
      return new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } });
    },
  },
};

describe('Worker Cloudflare (worker/index.ts)', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    assetsCalls.length = 0;
  });

  test('/api/news agrège les flux et renvoie l’état de chaque source', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === FEEDS[0].url) return new Response('erreur', { status: 500 });
      return new Response(RSS(`Article ${url}`));
    }) as typeof fetch;

    const res = await worker.fetch(new Request('https://w.example/api/news'), env);
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /s-maxage=600/);
    const body = (await res.json()) as { items: unknown[]; sources: { ok: boolean }[] };
    assert.strictEqual(body.sources.length, FEEDS.length);
    assert.strictEqual(body.sources.filter((s) => !s.ok).length, 1);
    assert.strictEqual(body.items.length, FEEDS.length - 1);
    assert.strictEqual(assetsCalls.length, 0);
  });

  test('/api/news : 502 si aucune source ne répond', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    const res = await worker.fetch(new Request('https://w.example/api/news'), env);
    assert.strictEqual(res.status, 502);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
  });

  test('méthode non GET → 405 ; route API inconnue → 404 JSON ; le reste → fichiers statiques', async () => {
    const post = await worker.fetch(new Request('https://w.example/api/news', { method: 'POST' }), env);
    assert.strictEqual(post.status, 405);
    const unknown = await worker.fetch(new Request('https://w.example/api/gdelt'), env);
    assert.strictEqual(unknown.status, 404);
    assert.deepStrictEqual(await unknown.json(), { error: 'Route API introuvable' });
    const page = await worker.fetch(new Request('https://w.example/favoris'), env);
    assert.strictEqual(page.status, 200);
    assert.deepStrictEqual(assetsCalls, ['/favoris']);
  });
});
