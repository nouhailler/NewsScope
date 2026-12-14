import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type WorkerEnv } from '../worker/index';
import { GDELT_DOC_API } from '../shared/gdeltProxy';

const assetsCalls: string[] = [];
const env: WorkerEnv = {
  ASSETS: {
    async fetch(request: Request) {
      assetsCalls.push(new URL(request.url).pathname);
      return new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    },
  },
};

describe('Point d’entrée Cloudflare Workers (worker/index.ts)', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    assetsCalls.length = 0;
  });

  test('les pages et fichiers statiques sont servis par ASSETS', async () => {
    const res = await worker.fetch(new Request('https://w.example/favoris'), env);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(assetsCalls, ['/favoris']);
  });

  test('route API inconnue → 404 JSON, jamais index.html', async () => {
    const res = await worker.fetch(new Request('https://w.example/api/nope'), env);
    assert.strictEqual(res.status, 404);
    assert.deepStrictEqual(await res.json(), { error: 'Route API introuvable' });
    assert.strictEqual(assetsCalls.length, 0);
  });

  test('/api/gdelt : OPTIONS 204, POST 405, GET validé puis relayé vers GDELT', async () => {
    const opt = await worker.fetch(new Request('https://w.example/api/gdelt', { method: 'OPTIONS' }), env);
    assert.strictEqual(opt.status, 204);
    const post = await worker.fetch(new Request('https://w.example/api/gdelt', { method: 'POST' }), env);
    assert.strictEqual(post.status, 405);
    const bad = await worker.fetch(new Request('https://w.example/api/gdelt'), env);
    assert.strictEqual(bad.status, 400);

    const seen: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return new Response(JSON.stringify({ articles: [] }), { status: 200 });
    }) as typeof fetch;
    const ok = await worker.fetch(new Request('https://w.example/api/gdelt?query=ukraine'), env);
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.headers.get('x-upstream'), 'direct');
    assert.ok(seen[0].startsWith(GDELT_DOC_API));
    assert.strictEqual(assetsCalls.length, 0);
  });
});
