import 'fake-indexeddb/auto';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Dispatch } from '../src/types';
import {
  CACHE_TTL_MS,
  getArchivedDispatches,
  getCachedDispatches,
  getFavoriteIds,
  purgeAll,
  purgeCache,
  resetDbPromiseForTests,
  saveCacheBatch,
  toggleFavorite,
} from '../src/utils/indexedDB';

const d = (id: string, publishedAt = '2026-12-14T08:00:00.000Z'): Dispatch => ({
  id,
  title: `Titre ${id}`,
  summary: '',
  url: `https://site.example/${id}`,
  sourceId: 'lemonde',
  sourceName: 'Le Monde',
  site: 'lemonde.fr',
  lang: 'fr',
  publishedAt,
  provenance: 'live',
});

describe('Stockage local IndexedDB', () => {
  beforeEach(async () => {
    resetDbPromiseForTests();
    await purgeAll();
  });

  test('cache : enregistré avec provenance « cache », expiré après 24 h', async () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    await saveCacheBatch([d('a'), d('b', '2026-12-14T09:00:00.000Z')], now);
    const cached = await getCachedDispatches(now);
    assert.deepStrictEqual(cached.map((x) => [x.id, x.provenance]), [['b', 'cache'], ['a', 'cache']]);
    assert.strictEqual((await getCachedDispatches(now + CACHE_TTL_MS + 1)).length, 0);
    await purgeCache();
    assert.strictEqual((await getCachedDispatches(now)).length, 0);
  });

  test('favori : ajouté puis archivé (lisible hors-ligne), retiré sans toucher l’archive', async () => {
    assert.deepStrictEqual(await toggleFavorite('a', d('a')), ['a']);
    assert.deepStrictEqual(await getFavoriteIds(), ['a']);
    const archived = await getArchivedDispatches();
    assert.strictEqual(archived[0].provenance, 'archive');
    assert.ok(archived[0].archivedAt);
    assert.deepStrictEqual(await toggleFavorite('a'), []);
    assert.strictEqual((await getArchivedDispatches()).length, 1);
    await purgeAll();
    assert.strictEqual((await getArchivedDispatches()).length, 0);
  });
});
