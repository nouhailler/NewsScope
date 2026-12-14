import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app, { resetServerProxyStateForTests } from '../server';
import { onRequestGet } from '../functions/api/gdelt';
import {
  RELAY_TOKEN_HEADER,
  buildRelayUrl,
  fetchGdeltViaRelay,
  relayTokenMatches,
} from '../shared/gdeltRelay';
import { GDELT_DOC_API } from '../shared/gdeltProxy';

const TARGET = `${GDELT_DOC_API}?query=ukraine&mode=artlist&maxrecords=5&format=json&sort=DateDesc&timespan=24h`;

const jsonRes = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

async function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind ephemeral port');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('Relais GDELT (Cloudflare Pages → serveur à IP propre)', () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.RELAY_TOKEN;

  beforeEach(() => resetServerProxyStateForTests());
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.RELAY_TOKEN;
    else process.env.RELAY_TOKEN = originalToken;
  });

  test('relayTokenMatches compare exactement et refuse les valeurs absentes', () => {
    assert.strictEqual(relayTokenMatches('s3cret-token', 's3cret-token'), true);
    assert.strictEqual(relayTokenMatches('s3cret-token', 's3cret-tokem'), false);
    assert.strictEqual(relayTokenMatches('s3cret-token', 's3cret'), false);
    assert.strictEqual(relayTokenMatches('s3cret-token', ''), false);
    assert.strictEqual(relayTokenMatches('s3cret-token', undefined), false);
    assert.strictEqual(relayTokenMatches('', ''), false);
  });

  test('buildRelayUrl reprend uniquement les paramètres validés, sur /api/gdelt du relais', () => {
    const url = new URL(buildRelayUrl('https://relais.example.org/ignored/path', TARGET));
    assert.strictEqual(url.origin, 'https://relais.example.org');
    assert.strictEqual(url.pathname, '/api/gdelt');
    assert.strictEqual(url.searchParams.get('query'), 'ukraine');
    assert.strictEqual(url.searchParams.get('maxrecords'), '5');
  });

  test('fetchGdeltViaRelay transmet le jeton, les succès, les 429 et convertit 401 / panne réseau', async () => {
    let seenToken: string | null = null;
    const ok = await fetchGdeltViaRelay('https://relais.example.org', 'tok', TARGET, {
      fetchFn: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenToken = new Headers(init?.headers).get(RELAY_TOKEN_HEADER);
        return jsonRes(200, { articles: [{ url: 'https://a.fr/x' }] });
      }) as typeof fetch,
    });
    assert.strictEqual(seenToken, 'tok');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.cacheable, true);
    assert.deepStrictEqual(JSON.parse(ok.body), { articles: [{ url: 'https://a.fr/x' }] });

    const limited = await fetchGdeltViaRelay('https://relais.example.org', 'tok', TARGET, {
      fetchFn: (async () => jsonRes(429, { error: 'GDELT 429' }, { 'Retry-After': '7' })) as typeof fetch,
    });
    assert.strictEqual(limited.status, 429);
    assert.strictEqual(limited.retryAfter, '7');
    assert.strictEqual(limited.cacheable, false);

    const denied = await fetchGdeltViaRelay('https://relais.example.org', 'bad', TARGET, {
      fetchFn: (async () => jsonRes(401, { error: 'Jeton de relais manquant ou invalide' })) as typeof fetch,
    });
    assert.strictEqual(denied.status, 502);
    assert.match(JSON.parse(denied.body).error, /jeton refusé/);

    const down = await fetchGdeltViaRelay('https://relais.example.org', 'tok', TARGET, {
      fetchFn: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    assert.strictEqual(down.status, 502);

    const html = await fetchGdeltViaRelay('https://relais.example.org', 'tok', TARGET, {
      fetchFn: (async () => new Response('<html></html>', { status: 200 })) as typeof fetch,
    });
    assert.strictEqual(html.status, 502);
  });

  test('serveur Express : avec RELAY_TOKEN, /api/gdelt exige le jeton', async () => {
    process.env.RELAY_TOKEN = 'relay-test-token';
    let upstreamCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith('http://127.0.0.1:')) return originalFetch(input, init);
      upstreamCount++;
      return jsonRes(200, { articles: [] });
    }) as typeof fetch;

    const srv = await startTestServer();
    try {
      const noToken = await originalFetch(`${srv.baseUrl}/api/gdelt?query=ukraine`);
      assert.strictEqual(noToken.status, 401);
      const wrong = await originalFetch(`${srv.baseUrl}/api/gdelt?query=ukraine`, {
        headers: { [RELAY_TOKEN_HEADER]: 'nope' },
      });
      assert.strictEqual(wrong.status, 401);
      assert.strictEqual(upstreamCount, 0);

      const good = await originalFetch(`${srv.baseUrl}/api/gdelt?query=ukraine`, {
        headers: { [RELAY_TOKEN_HEADER]: 'relay-test-token' },
      });
      assert.strictEqual(good.status, 200);
      assert.strictEqual(upstreamCount, 1);
    } finally {
      await srv.close();
    }
  });

  test('fonction Cloudflare : sans relais configuré, appel direct à GDELT (X-Upstream: direct)', async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return jsonRes(200, { articles: [] });
    }) as typeof fetch;
    const res = await onRequestGet({
      request: new Request('https://site.pages.dev/api/gdelt?query=ukraine'),
      env: { GDELT_RELAY_URL: 'https://relais.example.org' }, // jeton absent → relais ignoré
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('x-upstream'), 'direct');
    assert.ok(seen[0].startsWith(GDELT_DOC_API));
  });

  test('bout en bout : fonction Cloudflare → serveur relais Express → GDELT', async () => {
    process.env.RELAY_TOKEN = 'e2e-token';
    const gdeltCalls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:')) return originalFetch(input, init);
      gdeltCalls.push(url);
      return jsonRes(200, {
        articles: [{ url: 'https://www.lemonde.fr/a.html', title: 'Relayé', seendate: '20261214T100000Z' }],
      });
    }) as typeof fetch;

    const srv = await startTestServer();
    try {
      const res = await onRequestGet({
        request: new Request('https://site.pages.dev/api/gdelt?query=ukraine&maxrecords=5'),
        env: { GDELT_RELAY_URL: srv.baseUrl, GDELT_RELAY_TOKEN: 'e2e-token' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers.get('x-upstream'), 'relay');
      const body = (await res.json()) as { articles: { title: string }[] };
      assert.strictEqual(body.articles[0].title, 'Relayé');
      assert.strictEqual(gdeltCalls.length, 1);
      assert.ok(gdeltCalls[0].startsWith(GDELT_DOC_API));

      // Mauvais jeton côté Cloudflare → 502 explicite, GDELT non appelé
      resetServerProxyStateForTests();
      const bad = await onRequestGet({
        request: new Request('https://site.pages.dev/api/gdelt?query=other'),
        env: { GDELT_RELAY_URL: srv.baseUrl, GDELT_RELAY_TOKEN: 'wrong' },
      });
      assert.strictEqual(bad.status, 502);
      assert.strictEqual(gdeltCalls.length, 1);
    } finally {
      await srv.close();
    }
  });
});
