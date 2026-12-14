import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildGdeltQueryUrl, buildGdeltQuery, sanitizeKeywordQuery } from '../src/services/gdeltService';

function queryOf(url: string): string {
  return new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('query') ?? '';
}

/**
 * Vérifie les règles de syntaxe GDELT DOC 2.0 qui, enfreintes, font renvoyer un message texte au lieu de JSON.
 */
function assertValidGdeltSyntax(query: string): void {
  assert.ok(!/\bAND\b/.test(query), `« AND » n'est pas un opérateur GDELT : ${query}`);
  assert.ok(!/\bNOT\b/.test(query), `« NOT » n'est pas un opérateur GDELT : ${query}`);
  let depth = 0;
  for (const ch of query) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    assert.ok(depth <= 1, `parenthèses imbriquées interdites : ${query}`);
    assert.ok(depth >= 0, `parenthèses déséquilibrées : ${query}`);
  }
  assert.strictEqual(depth, 0);
  for (const group of query.match(/\(([^)]*)\)/g) ?? []) {
    assert.ok(/ OR /.test(group), `parenthèses autorisées uniquement autour d'un OR : ${group}`);
  }
}

describe('Query Builder & Filter Tests', () => {
  test('agencies scope builds a domain OR-group with valid syntax', () => {
    const url = buildGdeltQueryUrl(
      {
        sourceScope: 'agencies',
        agencies: { reuters: true, bloomberg: true, afp: true },
        timeWindow: '24h',
        batchLimit: 25,
        sortMode: 'recent',
      },
      true
    );
    assert.ok(url.startsWith('/api/gdelt?'));
    const q = queryOf(url);
    assert.strictEqual(q, '(domain:reuters.com OR domain:bloomberg.com OR domain:afp.com)');
    assert.ok(url.includes('maxrecords=25'));
    assert.ok(url.includes('timespan=24h'));
    assert.ok(url.includes('sort=DateDesc'));
  });

  test('a single agency is not wrapped in parentheses (GDELT rejects parentheses without OR)', () => {
    const url = buildGdeltQueryUrl(
      { sourceScope: 'agencies', agencies: { reuters: true, bloomberg: false, afp: false } },
      false
    );
    assert.ok(url.startsWith('https://api.gdeltproject.org/api/v2/doc/doc?'));
    assert.strictEqual(queryOf(url), 'domain:reuters.com');
  });

  test('default press scope includes agencies and international press outlets', () => {
    const q = buildGdeltQuery({}).query;
    assert.ok(q.includes('domain:reuters.com'));
    assert.ok(q.includes('domain:lemonde.fr'));
    assert.ok(q.includes('domain:apnews.com'));
    assertValidGdeltSyntax(q);
  });

  test('all-sources scope drops the domain restriction when a keyword is present', () => {
    const q = buildGdeltQuery({ sourceScope: 'all', keyword: 'inflation' }).query;
    assert.strictEqual(q, 'inflation');
  });

  test('all-sources scope without any term falls back to the press panel with a warning', () => {
    const built = buildGdeltQuery({ sourceScope: 'all' });
    assert.ok(built.query.includes('domain:lemonde.fr'));
    assert.ok(built.warnings.length > 0);
  });

  test('multi-word keyword becomes implicit AND, without the literal AND operator', () => {
    const q = queryOf(buildGdeltQueryUrl({ sourceScope: 'all', keyword: 'taux BCE' }, true));
    assert.strictEqual(q, 'taux BCE');
  });

  test('relevance sorting uses HybridRel', () => {
    assert.ok(buildGdeltQueryUrl({ sortMode: 'relevance' }, true).includes('sort=HybridRel'));
  });

  test('topics are merged into one flat OR-group without too-short terms', () => {
    const q = buildGdeltQuery({
      sourceScope: 'agencies',
      activeTopics: ['Banques Centrales & Taux', 'Tech & IA'],
    }).query;
    assertValidGdeltSyntax(q);
    assert.ok(q.includes('"central bank"'));
    assert.ok(q.includes('"artificial intelligence"'));
    assert.ok(!/\bAI\b/.test(q));
    assert.ok(!/\bFed\b/.test(q));
  });
});

describe('Keyword sanitizer (GDELT syntax)', () => {
  const cases: Array<[string, string]> = [
    ['inflation AND euro', 'inflation euro'],
    ['inflation OR euro', '(inflation OR euro)'],
    ['taux NOT immobilier', 'taux -immobilier'],
    ['"banque centrale" OR BCE', '("banque centrale" OR BCE)'],
    ['(ECB OR "Federal Reserve") AND rates', '(ECB OR "Federal Reserve") rates'],
    ['((nested OR group))', '(nested OR group)'],
    ['(lonely)', 'lonely'],
    ['AI chips', 'chips'],
    ['domain:lemonde.fr budget', 'domain:lemonde.fr budget'],
    ['«guerre commerciale»', '"guerre commerciale"'],
  ];
  for (const [input, expected] of cases) {
    test(`${input} → ${expected}`, () => {
      const { query } = sanitizeKeywordQuery(input);
      assert.strictEqual(query, expected);
      assertValidGdeltSyntax(query);
    });
  }

  test('too-short terms produce a user-facing warning', () => {
    const { warnings } = sanitizeKeywordQuery('IA EU');
    assert.strictEqual(warnings.length, 2);
  });
});
