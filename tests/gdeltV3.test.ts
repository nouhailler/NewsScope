import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseGdeltJson } from '../shared/gdeltUpstream';
import { normalizeGdeltArticle } from '../src/services/gdeltNormalizer';
import {
  fetchLiveGdeltDispatches,
  resetRateLimitCooldownForTests,
  MIN_COOLDOWN_MS,
} from '../src/services/gdeltService';
import { createDefaultFilters } from '../src/utils/filterDefaults';

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('GDELT V3 robustness', () => {
  beforeEach(() => resetRateLimitCooldownForTests());

  test('parseGdeltJson treats empty body / {} as zero articles and repairs control characters', () => {
    assert.deepStrictEqual(parseGdeltJson(''), { articles: [] });
    assert.deepStrictEqual(parseGdeltJson('{}'), {});
    const broken = '{"articles":[{"url":"https://a.fr/x","title":"Ligne\u0001 cassée \\x"}]}';
    const parsed = parseGdeltJson(broken) as { articles: { title: string }[] };
    assert.strictEqual(parsed.articles.length, 1);
    assert.strictEqual(parseGdeltJson('The specified phrase is too short.'), null);
  });

  test('normalizer recognises press outlets and French language as returned by GDELT ("French")', () => {
    const d = normalizeGdeltArticle(
      { url: 'https://www.lemonde.fr/economie/article/x.html', title: 'Budget', language: 'French', seendate: '20261213T101500Z' },
      0
    )!;
    assert.strictEqual(d.language, 'fra');
    assert.strictEqual(d.agencyLabel, 'LE MONDE');
    assert.strictEqual(d.isThirdPartyMention, false);
    assert.strictEqual(d.thirdPartyWarning, undefined);
    assert.strictEqual(d.isCanonical, false);
  });

  test('default filters target the press panel, all languages, no strict agency filter', () => {
    const f = createDefaultFilters();
    assert.strictEqual(f.sourceScope, 'press');
    assert.strictEqual(f.language, 'ALL');
    assert.strictEqual(f.excludeThirdParty, false);
    assert.deepStrictEqual(f.activeTopics, []);
  });

  test('proxy 400 (GDELT syntax rejection) surfaces GDELT message as QUERY_REJECTED', async () => {
    const fetchFn = (async () =>
      new Response(JSON.stringify({ error: 'Requête refusée par GDELT', message: 'The specified phrase is too short.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const res = await fetchLiveGdeltDispatches({ keyword: 'test' }, fetchFn);
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.errorCategory, 'QUERY_REJECTED');
    assert.ok(res.error?.includes('too short'));
  });

  test('direct mode: GDELT plain-text error with HTTP 200 is not reported as invalid JSON', async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      if (calls === 1) return new Response('Not found', { status: 404 }); // proxy absent
      return new Response("Parentheses may only be used around OR'd statements.", { status: 200 });
    }) as typeof fetch;
    const res = await fetchLiveGdeltDispatches({ keyword: 'x' }, fetchFn);
    assert.strictEqual(res.errorCategory, 'QUERY_REJECTED');
    assert.strictEqual(res.isProxy, false);
  });

  test('waitForCooldown waits for the GDELT slot instead of failing with a local 429', async () => {
    const fetchFn = (async () => ok({ articles: [] })) as typeof fetch;
    const first = await fetchLiveGdeltDispatches({}, fetchFn);
    assert.strictEqual(first.success, true);

    const immediate = await fetchLiveGdeltDispatches({}, fetchFn);
    assert.strictEqual(immediate.rateLimited, true);

    const start = Date.now();
    const waited = await fetchLiveGdeltDispatches({}, fetchFn, { waitForCooldown: true });
    assert.strictEqual(waited.success, true);
    assert.ok(Date.now() - start >= MIN_COOLDOWN_MS - 1500);
  });
});
