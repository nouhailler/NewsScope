import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildGdeltQueryUrl,
  fetchLiveGdeltDispatches,
  resetRateLimitCooldownForTests,
} from '../src/services/gdeltService';
import app, { resetServerProxyStateForTests } from '../server';
import { onRequestGet, onRequestOptions } from '../functions/api/gdelt';

async function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

describe('GDELT Query Builder, Client Resilience, Express Proxy & Cloudflare Pages Function Integration Tests', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitCooldownForTests();
    resetServerProxyStateForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('buildGdeltQueryUrl supports language, activeTopics, boolean keywords, and manual date ranges', () => {
    const frTopicsUrl = buildGdeltQueryUrl({
      agencies: { reuters: true, bloomberg: false, afp: false },
      language: 'FR',
      activeTopics: ['Banques Centrales & Taux'],
      timeWindow: '7d',
      batchLimit: 50,
    });
    assert.ok(frTopicsUrl.includes('sourcelang%3Afrench'));
    assert.ok(frTopicsUrl.includes('central+bank') || frTopicsUrl.includes('central%20bank'));
    assert.ok(frTopicsUrl.includes('timespan=7d'));
    assert.ok(frTopicsUrl.includes('maxrecords=50'));

    const manualUrl = buildGdeltQueryUrl({
      keyword: 'inflation AND euro',
      language: 'EN',
      timeWindow: 'manual',
      startDate: '2026-12-01 08:00',
      endDate: '2026-12-10 18:30',
    });
    assert.ok(manualUrl.includes('sourcelang%3Aenglish'));
    assert.ok(manualUrl.includes('startdatetime=20261201080000'));
    assert.ok(manualUrl.includes('enddatetime=20261210183000'));
    assert.ok(!manualUrl.includes('timespan='));
  });

  test('fetchLiveGdeltDispatches retries bounded 504 gateway timeout and succeeds on retry', async () => {
    let calls = 0;
    const mockFetch = async () => {
      calls++;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: 'Gateway Timeout' }), { status: 504 });
      }
      return new Response(
        JSON.stringify({
          articles: [
            {
              url: 'https://www.reuters.com/markets/recovery-2026?utm_source=x',
              title: 'Reprise confirmée après 504',
              seendate: '20261213100000',
              language: 'fra',
            },
            {
              // Duplicate URL with different tracking params -> must be deduplicated
              url: 'https://www.reuters.com/markets/recovery-2026?fbclid=abc',
              title: 'Doublon tracking',
              seendate: '20261213100000',
              language: 'fra',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await fetchLiveGdeltDispatches({}, mockFetch as any, {
      maxRetries: 1,
      baseRetryDelayMs: 5,
    });

    assert.strictEqual(calls, 2);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.connectionStatus, 'operational');
    assert.strictEqual(result.dispatches.length, 1);
    assert.strictEqual(result.dispatches[0].provenance, 'live');
    assert.ok(result.dispatches[0].fetchedAt);
  });

  test('fetchLiveGdeltDispatches respects Retry-After header on HTTP 429', async () => {
    const mockFetch = async () =>
      new Response('Rate limit exceeded', {
        status: 429,
        headers: { 'Retry-After': '12' },
      });

    const res1 = await fetchLiveGdeltDispatches({}, mockFetch as any);
    assert.strictEqual(res1.success, false);
    assert.strictEqual(res1.connectionStatus, 'rate_limited');
    assert.strictEqual(res1.retryAfterMs, 12000);

    // Immediate second call blocked client-side without hitting fetch
    let calledAgain = false;
    const res2 = await fetchLiveGdeltDispatches({}, (async () => {
      calledAgain = true;
      return new Response('{}', { status: 200 });
    }) as any);
    assert.strictEqual(calledAgain, false);
    assert.strictEqual(res2.rateLimited, true);
  });

  test('fetchLiveGdeltDispatches supports AbortController external cancellation (stale guard)', async () => {
    const controller = new AbortController();
    const slowFetch = async (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted by caller');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const pending = fetchLiveGdeltDispatches({}, slowFetch as any, {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 15);
    const result = await pending;

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.stale, true);
    assert.strictEqual(result.connectionStatus, 'idle');
  });

  test('Express server /api/gdelt validates params, caches HITs, forwards 429, and rejects unknown /api routes with 404 JSON', async () => {
    let upstreamCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:')) {
        return originalFetch(input);
      }
      upstreamCount++;
      if (url.includes('trigger429')) {
        return new Response('Please wait', {
          status: 429,
          headers: { 'Retry-After': '9' },
        });
      }
      if (url.includes('badjson')) {
        return new Response('<html>bad upstream</html>', { status: 200 });
      }
      return new Response(
        JSON.stringify({
          articles: [
            {
              url: 'https://www.bloomberg.com/news/test-express',
              title: 'Test Express Proxy',
              seendate: '20261213110000',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const srv = await startTestServer();
    try {
      // 1. Validation 400
      const badRes = await originalFetch(`${srv.baseUrl}/api/gdelt`);
      assert.strictEqual(badRes.status, 400);

      // 2. First valid query -> MISS & caches result
      const ok1 = await originalFetch(
        `${srv.baseUrl}/api/gdelt?query=(domainis:bloomberg.com)&mode=artlist&maxrecords=10`
      );
      assert.strictEqual(ok1.status, 200);
      assert.strictEqual(ok1.headers.get('x-cache-status'), 'MISS');
      assert.strictEqual(ok1.headers.get('x-proxy-engine'), 'node-express');
      const json1 = (await ok1.json()) as { articles: unknown[] };
      assert.strictEqual(json1.articles.length, 1);

      // 3. Same query immediately -> HIT from cache (even within 5s cooldown!)
      const ok2 = await originalFetch(
        `${srv.baseUrl}/api/gdelt?query=(domainis:bloomberg.com)&mode=artlist&maxrecords=10`
      );
      assert.strictEqual(ok2.status, 200);
      assert.strictEqual(ok2.headers.get('x-cache-status'), 'HIT');
      assert.strictEqual(upstreamCount, 1);

      // 4. Different uncached query within 5s -> server cooldown 429
      const cooldownRes = await originalFetch(
        `${srv.baseUrl}/api/gdelt?query=trigger429`
      );
      assert.strictEqual(cooldownRes.status, 429);
      assert.ok(cooldownRes.headers.get('retry-after'));

      // 5. Reset cooldown -> upstream 429 forwarded
      resetServerProxyStateForTests();
      const upstream429 = await originalFetch(
        `${srv.baseUrl}/api/gdelt?query=trigger429`
      );
      assert.strictEqual(upstream429.status, 429);
      assert.strictEqual(upstream429.headers.get('retry-after'), '9');

      // 6. Reset cooldown -> invalid JSON upstream returns 502
      resetServerProxyStateForTests();
      const badJsonRes = await originalFetch(
        `${srv.baseUrl}/api/gdelt?query=badjson`
      );
      assert.strictEqual(badJsonRes.status, 502);

      // 7. Unknown /api route -> JSON 404 (not index.html)
      const unknownApi = await originalFetch(`${srv.baseUrl}/api/unknown`);
      assert.strictEqual(unknownApi.status, 404);
      const unknownBody = (await unknownApi.json()) as { error: string };
      assert.ok(unknownBody.error);
    } finally {
      await srv.close();
    }
  });

  test('Cloudflare Pages Function (functions/api/gdelt.ts) handles OPTIONS, validation, caching, 429, and 502', async () => {
    const optRes = await onRequestOptions();
    assert.strictEqual(optRes.status, 204);
    assert.strictEqual(optRes.headers.get('x-proxy-engine'), 'cloudflare-pages-function');
    assert.strictEqual(optRes.headers.get('access-control-allow-origin'), '*');

    // 400 validation
    const missingQueryRes = await onRequestGet({
      request: new Request('https://newsscope.pages.dev/api/gdelt'),
    });
    assert.strictEqual(missingQueryRes.status, 400);

    // Mock Cloudflare caches.default + fetch
    const cfCacheStore = new Map<string, Response>();
    (globalThis as any).caches = {
      default: {
        match: async (req: Request) => cfCacheStore.get(req.url)?.clone() || undefined,
        put: async (req: Request, res: Response) => {
          cfCacheStore.set(req.url, res.clone());
        },
      },
    };

    try {
      let cfUpstreamCalls = 0;
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        cfUpstreamCalls++;
        const url = String(input);
        if (url.includes('cf429')) {
          return new Response('Too fast', { status: 429, headers: { 'Retry-After': '7' } });
        }
        if (url.includes('cfbadjson')) {
          return new Response('not json', { status: 200 });
        }
        return new Response(JSON.stringify({ articles: [{ url: 'https://www.afp.com/fr/test', title: 'CF AFP' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      const req1 = new Request(
        'https://newsscope.pages.dev/api/gdelt?query=(domainis:afp.com)&maxrecords=10'
      );
      const res1 = await onRequestGet({ request: req1 });
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res1.headers.get('x-cache-status'), 'MISS');
      assert.strictEqual(res1.headers.get('x-proxy-engine'), 'cloudflare-pages-function');

      // Second request should hit Cloudflare caches.default
      const res2 = await onRequestGet({ request: req1 });
      assert.strictEqual(res2.status, 200);
      assert.strictEqual(res2.headers.get('x-cache-status'), 'HIT');
      assert.strictEqual(cfUpstreamCalls, 1);

      // 429 forwarding
      const res429 = await onRequestGet({
        request: new Request('https://newsscope.pages.dev/api/gdelt?query=cf429'),
      });
      assert.strictEqual(res429.status, 429);
      assert.strictEqual(res429.headers.get('retry-after'), '7');

      // 502 invalid JSON
      const res502 = await onRequestGet({
        request: new Request('https://newsscope.pages.dev/api/gdelt?query=cfbadjson'),
      });
      assert.strictEqual(res502.status, 502);
    } finally {
      delete (globalThis as any).caches;
    }
  });
});
