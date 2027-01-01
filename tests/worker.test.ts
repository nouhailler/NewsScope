import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type WorkerEnv } from '../worker/index';
import { onRequest } from '../functions/api/[[path]]';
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

  test('déploiement Cloudflare Pages : /api/news renvoie aussi les articles en JSON', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => new Response(RSS(`Article ${String(input)}`))) as typeof fetch;
    const res = await onRequest({ request: new Request('https://p.example/api/news'), env, waitUntil: () => {} });
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    assert.strictEqual(((await res.json()) as { items: unknown[] }).items.length, FEEDS.length);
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

  test('/api/feed : lit un flux personnel ; adresse refusée → 400 ; flux illisible → 502', async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (String(input).includes('vide')) return new Response('<html></html>');
      return new Response(RSS('Billet'));
    }) as typeof fetch;

    const ok = await worker.fetch(new Request('https://w.example/api/feed?url=blog.example.org%2Frss'), env);
    assert.strictEqual(ok.status, 200);
    assert.match(ok.headers.get('cache-control') ?? '', /s-maxage=600/);
    const body = (await ok.json()) as { url: string; items: unknown[] };
    assert.strictEqual(body.url, 'https://blog.example.org/rss');
    assert.strictEqual(body.items.length, 1);
    assert.deepStrictEqual(calls, ['https://blog.example.org/rss']);

    const refused = await worker.fetch(new Request('https://w.example/api/feed?url=http%3A%2F%2F127.0.0.1%2F'), env);
    assert.strictEqual(refused.status, 400);
    const missing = await worker.fetch(new Request('https://w.example/api/feed'), env);
    assert.strictEqual(missing.status, 400);

    const empty = await worker.fetch(new Request('https://w.example/api/feed?url=https%3A%2F%2Fvide.example%2F'), env);
    assert.strictEqual(empty.status, 502);
    assert.strictEqual(empty.headers.get('cache-control'), 'no-store');
    assert.match(((await empty.json()) as { error: string }).error, /aucun flux/);
    assert.strictEqual(calls.length, 2);
  });
});
