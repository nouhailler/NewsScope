import 'fake-indexeddb/auto';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatch } from '../src/types';
import {
  openNewsScopeDB,
  resetDbPromiseForTests,
  saveDispatchToIndexedDB,
  saveCacheBatchToIndexedDB,
  getAllCachedDispatches,
  getDispatchFromIndexedDB,
  removeDispatchFromCache,
  archiveDispatchInIndexedDB,
  unarchiveDispatchFromIndexedDB,
  getAllArchivedDispatches,
  addFavoriteToIndexedDB,
  getAllIndexedDBFavorites,
  getDemoFavoritesFromIndexedDB,
  saveFilterPresetToIndexedDB,
  getFilterPresetsFromIndexedDB,
  deleteFilterPresetFromIndexedDB,
  purgeCacheOnly,
  clearAllIndexedDB,
  pruneCacheStore,
  CACHE_TTL_MS,
  MAX_CACHE_ENTRIES,
  getStorageDiagnostics,
} from '../src/utils/indexedDB';
import {
  toggleRealFavorite,
  toggleDemoFavorite,
  migrateLegacyLocalStorageFavorites,
  calculateStorageSize,
  buildFavoritesExportPayload,
} from '../src/utils/storage';

function makeRealDispatch(id: string, overrides: Partial<Dispatch> = {}): Dispatch {
  return {
    id,
    isMock: false,
    provenance: 'live',
    agency: 'reuters',
    agencyLabel: 'REUTERS',
    agencyClass: '',
    isCanonical: true,
    isVerified: true,
    timestamp: new Date().toISOString(),
    timeAgo: 'À l’instant',
    utcTime: '12:00:00 UTC',
    fetchedAt: new Date().toISOString(),
    title: `Dépêche réelle ${id}`,
    excerpt: 'Extrait officiel GDELT',
    category: 'ÉCONOMIE',
    thematicTags: ['#GDELT_DOC2'],
    sha256: 'a'.repeat(64),
    canonicalUrl: `https://www.reuters.com/article/${id}`,
    cleanedUrl: `https://www.reuters.com/article/${id}`,
    removedTrackersCount: 0,
    gkgId: `GDELT-${id}`,
    sourceDomain: 'reuters.com',
    offlineAvailable: true,
    language: 'fra',
    ...overrides,
  };
}

function makeMockDispatch(id = 'doc_mock_1'): Dispatch {
  return makeRealDispatch(id, {
    isMock: true,
    provenance: 'demo',
    agencyLabel: 'REUTERS (DÉMO)',
  });
}

async function wipeDatabaseCompletely(): Promise<void> {
  resetDbPromiseForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('NewsScope_v1');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe('IndexedDB & Storage Isolation Integration Tests (fake-indexeddb)', () => {
  beforeEach(async () => {
    await wipeDatabaseCompletely();
  });

  test('v1 -> v2 migration removes mock dispatches from real stores and isolates doc_* favorites', async () => {
    // Seed a legacy v1 database manually
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('NewsScope_v1', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('dispatches', { keyPath: 'id' });
        db.createObjectStore('favorites', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['dispatches', 'favorites'], 'readwrite');
        tx.objectStore('dispatches').put(makeMockDispatch('doc_reuters_88c2f1'));
        tx.objectStore('dispatches').put({
          ...makeRealDispatch('gdelt_legacy_real_1'),
          provenance: undefined,
          cachedAt: undefined,
        });
        tx.objectStore('favorites').put({ id: 'doc_reuters_88c2f1', savedAt: '2025-03-30T10:00:00Z' });
        tx.objectStore('favorites').put({ id: 'gdelt_legacy_real_1', savedAt: '2026-12-10T10:00:00Z' });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });

    resetDbPromiseForTests();
    await openNewsScopeDB();

    const cached = await getAllCachedDispatches();
    const realFavs = await getAllIndexedDBFavorites();
    const demoFavs = await getDemoFavoritesFromIndexedDB();

    assert.strictEqual(cached.length, 1);
    assert.strictEqual(cached[0].id, 'gdelt_legacy_real_1');
    assert.strictEqual(cached[0].provenance, 'cache');

    assert.deepStrictEqual(realFavs, ['gdelt_legacy_real_1']);
    assert.deepStrictEqual(demoFavs, ['doc_reuters_88c2f1']);
  });

  test('strictly rejects mock dispatches from real cache, archives, and real favorites', async () => {
    const mock = makeMockDispatch('doc_demo_test');

    assert.strictEqual(await saveDispatchToIndexedDB(mock), false);
    assert.strictEqual(await saveCacheBatchToIndexedDB([mock]), 0);
    assert.strictEqual(await archiveDispatchInIndexedDB(mock), null);
    assert.strictEqual(await addFavoriteToIndexedDB(mock.id, mock), false);

    const favsAfter = await toggleRealFavorite(mock.id, mock);
    assert.strictEqual(favsAfter.length, 0);
    assert.strictEqual((await getAllCachedDispatches()).length, 0);
    assert.strictEqual((await getAllArchivedDispatches()).length, 0);
  });

  test('demo favorites are isolated in demo_favorites and never appear in real favorites', async () => {
    const demoFavs = await toggleDemoFavorite('doc_reuters_88c2f1');
    assert.deepStrictEqual(demoFavs, ['doc_reuters_88c2f1']);
    assert.deepStrictEqual(await getAllIndexedDBFavorites(), []);

    const real = makeRealDispatch('real_reuters_1');
    const realFavs = await toggleRealFavorite(real.id, real);
    assert.deepStrictEqual(realFavs, ['real_reuters_1']);
    assert.deepStrictEqual(await getDemoFavoritesFromIndexedDB(), ['doc_reuters_88c2f1']);
    assert.strictEqual((await getAllArchivedDispatches()).length, 1);
  });

  test('cache enforces 24h TTL and 250-entry LRU limit while archives stay preserved', async () => {
    const expired = makeRealDispatch('expired_1', {
      cachedAt: new Date(Date.now() - CACHE_TTL_MS - 60_000).toISOString(),
    });
    const archivedExpired = makeRealDispatch('archived_old_1', {
      timestamp: new Date(Date.now() - CACHE_TTL_MS * 10).toISOString(),
    });

    await saveDispatchToIndexedDB(expired);
    await archiveDispatchInIndexedDB(archivedExpired);

    // Insert 260 fresh entries in batch
    const batch: Dispatch[] = [];
    const baseMs = Date.now();
    for (let i = 0; i < 260; i++) {
      batch.push(
        makeRealDispatch(`batch_${i}`, {
          cachedAt: new Date(baseMs + i * 10).toISOString(),
        })
      );
    }
    await saveCacheBatchToIndexedDB(batch);

    const removedExpired = await pruneCacheStore(baseMs + 5000);
    assert.ok(removedExpired >= 0);

    const cached = await getAllCachedDispatches();
    assert.strictEqual(cached.length, MAX_CACHE_ENTRIES);
    assert.strictEqual(cached.some((d) => d.id === 'expired_1'), false);

    // Archives must remain intact and never pruned by cache LRU
    const archives = await getAllArchivedDispatches();
    assert.strictEqual(archives.length, 1);
    assert.strictEqual(archives[0].id, 'archived_old_1');
    assert.strictEqual(archives[0].provenance, 'archive');
  });

  test('purgeCacheOnly clears transient cache without deleting archives or real favorites', async () => {
    const d1 = makeRealDispatch('cache_only_1');
    const d2 = makeRealDispatch('fav_archived_1');

    await saveDispatchToIndexedDB(d1);
    await toggleRealFavorite(d2.id, d2);

    await purgeCacheOnly();

    assert.strictEqual((await getAllCachedDispatches()).length, 0);
    assert.strictEqual((await getAllArchivedDispatches()).length, 1);
    assert.deepStrictEqual(await getAllIndexedDBFavorites(), ['fav_archived_1']);
  });

  test('removeDispatchFromCache and unarchiveDispatchFromIndexedDB delete targeted records cleanly', async () => {
    const d1 = makeRealDispatch('target_1');
    await saveDispatchToIndexedDB(d1);
    await archiveDispatchInIndexedDB(d1);

    assert.strictEqual((await getDispatchFromIndexedDB(d1.id))?.provenance, 'archive');
    await unarchiveDispatchFromIndexedDB(d1.id);
    assert.strictEqual((await getDispatchFromIndexedDB(d1.id))?.provenance, 'cache');
    await removeDispatchFromCache(d1.id);
    assert.strictEqual(await getDispatchFromIndexedDB(d1.id), null);
  });

  test('saves, lists, and deletes filter presets in IndexedDB', async () => {
    await saveFilterPresetToIndexedDB({
      id: 'preset_bce',
      name: 'BCE & Inflation',
      savedAt: '2026-12-13T10:00:00Z',
      filters: {
        agencies: { reuters: true, bloomberg: true, afp: false },
        excludeThirdParty: true,
        keyword: 'BCE',
        timeWindow: '24h',
        sortMode: 'recent',
        startDate: '2026-12-12 00:00',
        endDate: '2026-12-13 00:00',
        language: 'FR',
        batchLimit: 25,
        activeTopics: ['Banques Centrales & Taux'],
        urlSanitization: true,
      },
    });

    const list = await getFilterPresetsFromIndexedDB();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].name, 'BCE & Inflation');

    await deleteFilterPresetFromIndexedDB('preset_bce');
    assert.strictEqual((await getFilterPresetsFromIndexedDB()).length, 0);
  });

  test('clearAllIndexedDB, storage diagnostics, and export payload behave accurately', async () => {
    const d1 = makeRealDispatch('export_1');
    await saveDispatchToIndexedDB(d1);
    await archiveDispatchInIndexedDB(d1);

    const diag = await getStorageDiagnostics();
    assert.strictEqual(diag.available, true);
    assert.strictEqual(diag.cachedCount, 1);
    assert.strictEqual(diag.archivedCount, 1);

    const sizeLabel = calculateStorageSize([d1]);
    assert.ok(sizeLabel.includes('Ko alloués'));

    const payload = buildFavoritesExportPayload([d1]);
    assert.strictEqual(payload.schema, 'NewsScope_v2');
    assert.strictEqual(payload.dispatches[0].provenance, 'live');
    assert.strictEqual(payload.dispatches[0].is_mock, false);

    await clearAllIndexedDB();
    assert.strictEqual((await getAllCachedDispatches()).length, 0);
    assert.strictEqual((await getAllArchivedDispatches()).length, 0);
  });

  test('migrateLegacyLocalStorageFavorites is safe when window/localStorage is absent', async () => {
    await migrateLegacyLocalStorageFavorites();
    assert.deepStrictEqual(await getAllIndexedDBFavorites(), []);
  });
});
