/**
 * NewsScope — Moteur de persistance IndexedDB v2 (avec séparation stricte provenance/cache/archives)
 *
 * Base : NewsScope_v1 (version 2)
 * Stores :
 * - `dispatches` (clé : `id`) : Cache temporaire des dépêches réelles (TTL 24h, max 250 entrées, jamais de mock)
 * - `archives`   (clé : `id`) : Archives pérennes explicites de dépêches réelles uniquement (sans expiration)
 * - `favorites`  (clé : `id`) : Identifiants favoris de dépêches réelles uniquement
 * - `demo_favorites` (clé : `id`) : Identifiants favoris isolés du mode Démonstration (jamais mélangés au réel)
 * - `presets`    (clé : `id`) : Préréglages de filtres enregistrés par l'utilisateur
 */

import { Dispatch, SavedPreset } from '../types';

const DB_NAME = 'NewsScope_v1';
const DB_VERSION = 2;
const STORE_DISPATCHES = 'dispatches';
const STORE_ARCHIVES = 'archives';
const STORE_FAVORITES = 'favorites';
const STORE_DEMO_FAVORITES = 'demo_favorites';
const STORE_PRESETS = 'presets';

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 heures de rétention pour le cache temporaire
export const MAX_CACHE_ENTRIES = 250;

let dbPromise: Promise<IDBDatabase> | null = null;
let migrationDone = false;

export function resetDbPromiseForTests(): void {
  dbPromise = null;
  migrationDone = false;
}

function getIndexedDBFactory(): IDBFactory | null {
  if (typeof globalThis !== 'undefined' && (globalThis as any).indexedDB) {
    return (globalThis as any).indexedDB as IDBFactory;
  }
  if (typeof window !== 'undefined' && window.indexedDB) {
    return window.indexedDB;
  }
  return null;
}

export function openNewsScopeDB(): Promise<IDBDatabase> {
  const idb = getIndexedDBFactory();
  if (!idb) {
    return Promise.reject(new Error('IndexedDB non disponible dans cet environnement'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DISPATCHES)) {
        db.createObjectStore(STORE_DISPATCHES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ARCHIVES)) {
        db.createObjectStore(STORE_ARCHIVES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FAVORITES)) {
        db.createObjectStore(STORE_FAVORITES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DEMO_FAVORITES)) {
        db.createObjectStore(STORE_DEMO_FAVORITES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PRESETS)) {
        db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
      }
    };

    request.onsuccess = async () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      if (!migrationDone) {
        migrationDone = true;
        try {
          await migrateLegacyRecordsV1ToV2(db);
        } catch (err) {
          console.warn('[IndexedDB] Avertissement migration v1->v2 :', err);
        }
      }
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Erreur ouverture IndexedDB'));
    };
  });

  return dbPromise;
}

/**
 * Migration non destructive v1 -> v2 :
 * - Supprime du cache réel toute ancienne donnée synthétique (`isMock === true` ou `provenance === 'demo'`)
 * - Transfère les éventuels favoris `isMock` historiques vers `demo_favorites` afin d'éviter toute perte tout en isolant le réel
 * - Marque les anciennes dépêches réelles valides avec `provenance: 'cache'` et `cachedAt` si absents
 */
async function migrateLegacyRecordsV1ToV2(db: IDBDatabase): Promise<void> {
  const storeNames = [STORE_DISPATCHES, STORE_FAVORITES, STORE_DEMO_FAVORITES].filter((s) =>
    db.objectStoreNames.contains(s)
  );
  if (storeNames.length < 3) return;

  const tx = db.transaction([STORE_DISPATCHES, STORE_FAVORITES, STORE_DEMO_FAVORITES], 'readwrite');
  const dispatchStore = tx.objectStore(STORE_DISPATCHES);
  const favStore = tx.objectStore(STORE_FAVORITES);
  const demoFavStore = tx.objectStore(STORE_DEMO_FAVORITES);

  const allDispatches = await new Promise<Dispatch[]>((resolve, reject) => {
    const req = dispatchStore.getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });

  const mockIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const d of allDispatches) {
    if (!d || typeof d.id !== 'string') continue;
    if (d.isMock || d.provenance === 'demo' || d.id.startsWith('doc_')) {
      mockIds.add(d.id);
      dispatchStore.delete(d.id);
    } else if (!d.provenance || !d.cachedAt) {
      dispatchStore.put({
        ...d,
        isMock: false,
        provenance: d.provenance === 'archive' ? 'archive' : 'cache',
        cachedAt: d.cachedAt || d.fetchedAt || nowIso,
      });
    }
  }

  const allFavKeys = await new Promise<string[]>((resolve, reject) => {
    const req = favStore.getAllKeys();
    req.onsuccess = () => resolve(req.result.map(String));
    req.onerror = () => reject(req.error);
  });

  for (const favId of allFavKeys) {
    if (mockIds.has(favId) || favId.startsWith('doc_')) {
      favStore.delete(favId);
      demoFavStore.put({ id: favId, savedAt: nowIso });
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function isRealDispatch(dispatch?: Dispatch | null): dispatch is Dispatch {
  return !!dispatch && !dispatch.isMock && dispatch.provenance !== 'demo';
}

function isCacheEntryValid(dispatch: Dispatch, nowMs: number = Date.now()): boolean {
  if (!isRealDispatch(dispatch)) return false;
  const ref = dispatch.cachedAt || dispatch.fetchedAt || dispatch.timestamp;
  if (!ref) return true;
  const parsed = Date.parse(ref);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed <= CACHE_TTL_MS;
}

/**
 * Purge les entrées expirées (> 24h) et applique le plafond LRU (250 entrées max)
 * sur le cache temporaire `dispatches` uniquement (ne touche jamais `archives`).
 */
export async function pruneCacheStore(nowMs: number = Date.now()): Promise<number> {
  if (!getIndexedDBFactory()) return 0;
  try {
    const db = await openNewsScopeDB();
    const all = await new Promise<Dispatch[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DISPATCHES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_DISPATCHES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    });

    const valid: Dispatch[] = [];
    const toDelete: string[] = [];

    for (const d of all) {
      if (!isCacheEntryValid(d, nowMs)) {
        if (d?.id) toDelete.push(d.id);
      } else {
        valid.push(d);
      }
    }

    if (valid.length > MAX_CACHE_ENTRIES) {
      valid.sort((a, b) => {
        const ta = Date.parse(a.cachedAt || a.fetchedAt || a.timestamp || '') || 0;
        const tb = Date.parse(b.cachedAt || b.fetchedAt || b.timestamp || '') || 0;
        return tb - ta;
      });
      for (let i = MAX_CACHE_ENTRIES; i < valid.length; i++) {
        toDelete.push(valid[i].id);
      }
    }

    if (toDelete.length > 0) {
      const tx = db.transaction(STORE_DISPATCHES, 'readwrite');
      const store = tx.objectStore(STORE_DISPATCHES);
      for (const id of toDelete) {
        store.delete(id);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    return toDelete.length;
  } catch (err) {
    console.warn('[IndexedDB] Échec purge LRU cache :', err);
    return 0;
  }
}

export async function saveDispatchToIndexedDB(dispatch: Dispatch): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  if (!isRealDispatch(dispatch)) {
    // Règle d'isolation P0 : interdiction stricte d'enregistrer une donnée démo dans le cache réel
    return false;
  }
  try {
    const db = await openNewsScopeDB();
    const nowIso = new Date().toISOString();
    const record: Dispatch = {
      ...dispatch,
      isMock: false,
      provenance: 'cache',
      fetchedAt: dispatch.fetchedAt || nowIso,
      cachedAt: dispatch.cachedAt || nowIso,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DISPATCHES, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE_DISPATCHES).put(record);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Échec de sauvegarde cache :', err);
    return false;
  }
}

export async function saveCacheBatchToIndexedDB(dispatches: Dispatch[]): Promise<number> {
  if (!getIndexedDBFactory()) return 0;
  const realOnes = dispatches.filter(isRealDispatch);
  if (realOnes.length === 0) return 0;

  try {
    const db = await openNewsScopeDB();
    const nowIso = new Date().toISOString();
    const tx = db.transaction(STORE_DISPATCHES, 'readwrite');
    const store = tx.objectStore(STORE_DISPATCHES);

    for (const d of realOnes) {
      store.put({
        ...d,
        isMock: false,
        provenance: 'cache',
        fetchedAt: d.fetchedAt || nowIso,
        cachedAt: nowIso,
      });
    }

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await pruneCacheStore();
    return realOnes.length;
  } catch (err) {
    console.warn('[IndexedDB] Échec sauvegarde lot cache :', err);
    return 0;
  }
}

export async function getDispatchFromIndexedDB(id: string): Promise<Dispatch | null> {
  if (!getIndexedDBFactory()) return null;
  try {
    const db = await openNewsScopeDB();
    // Vérifier d'abord les archives puis le cache
    const archived = await new Promise<Dispatch | null>((resolve, reject) => {
      const tx = db.transaction(STORE_ARCHIVES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_ARCHIVES).get(id);
      req.onsuccess = () => resolve(req.result || null);
    });
    if (archived && isRealDispatch(archived)) {
      return { ...archived, provenance: 'archive' };
    }

    const cached = await new Promise<Dispatch | null>((resolve, reject) => {
      const tx = db.transaction(STORE_DISPATCHES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_DISPATCHES).get(id);
      req.onsuccess = () => resolve(req.result || null);
    });
    if (cached && isCacheEntryValid(cached)) {
      return { ...cached, provenance: 'cache' };
    }
    return null;
  } catch (err) {
    console.warn('[IndexedDB] Échec de lecture de dépêche :', err);
    return null;
  }
}

export async function getAllCachedDispatches(): Promise<Dispatch[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    await pruneCacheStore();
    const db = await openNewsScopeDB();
    const rows = await new Promise<Dispatch[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DISPATCHES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_DISPATCHES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    });
    return rows
      .filter((d) => isCacheEntryValid(d))
      .map((d) => ({ ...d, isMock: false, provenance: 'cache' as const }))
      .sort((a, b) => {
        const ta = Date.parse(a.cachedAt || a.timestamp || '') || 0;
        const tb = Date.parse(b.cachedAt || b.timestamp || '') || 0;
        return tb - ta;
      });
  } catch (err) {
    console.warn('[IndexedDB] Échec lecture cache :', err);
    return [];
  }
}

export async function removeDispatchFromCache(id: string): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_DISPATCHES, 'readwrite');
    tx.objectStore(STORE_DISPATCHES).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Échec suppression entrée cache :', err);
    return false;
  }
}

/**
 * Archives pérennes : réservées aux dépêches réelles explicitement archivées
 * (jamais de données démo, sans expiration TTL).
 */
export async function archiveDispatchInIndexedDB(dispatch: Dispatch): Promise<Dispatch | null> {
  if (!getIndexedDBFactory()) return null;
  if (!isRealDispatch(dispatch)) {
    return null;
  }
  try {
    const db = await openNewsScopeDB();
    const nowIso = new Date().toISOString();
    const archivedRecord: Dispatch = {
      ...dispatch,
      isMock: false,
      provenance: 'archive',
      archivedAt: dispatch.archivedAt || nowIso,
      fetchedAt: dispatch.fetchedAt || nowIso,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ARCHIVES, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE_ARCHIVES).put(archivedRecord);
    });
    return archivedRecord;
  } catch (err) {
    console.warn('[IndexedDB] Échec archivage dépêche :', err);
    return null;
  }
}

export async function unarchiveDispatchFromIndexedDB(id: string): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_ARCHIVES, 'readwrite');
    tx.objectStore(STORE_ARCHIVES).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Échec désarchivage :', err);
    return false;
  }
}

export async function getAllArchivedDispatches(): Promise<Dispatch[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    const db = await openNewsScopeDB();
    const rows = await new Promise<Dispatch[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ARCHIVES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_ARCHIVES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    });
    return rows
      .filter(isRealDispatch)
      .map((d) => ({ ...d, isMock: false, provenance: 'archive' as const }))
      .sort((a, b) => {
        const ta = Date.parse(a.archivedAt || a.timestamp || '') || 0;
        const tb = Date.parse(b.archivedAt || b.timestamp || '') || 0;
        return tb - ta;
      });
  } catch (err) {
    console.warn('[IndexedDB] Échec lecture archives :', err);
    return [];
  }
}

/**
 * Favoris réels (uniquement dépêches réelles ; ajout archive automatiquement si fourni).
 */
export async function getAllIndexedDBFavorites(): Promise<string[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    const db = await openNewsScopeDB();
    return await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(STORE_FAVORITES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_FAVORITES).getAllKeys();
      req.onsuccess = () => resolve(req.result.map(String));
    });
  } catch (err) {
    console.warn('[IndexedDB] Échec lecture favoris :', err);
    return [];
  }
}

export async function addFavoriteToIndexedDB(id: string, dispatch?: Dispatch): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  if (dispatch && !isRealDispatch(dispatch)) {
    // Refuse toute contamination du store réel par une donnée démo
    return false;
  }
  try {
    const db = await openNewsScopeDB();
    const nowIso = new Date().toISOString();
    const tx = db.transaction([STORE_FAVORITES, STORE_ARCHIVES], 'readwrite');
    tx.objectStore(STORE_FAVORITES).put({ id, savedAt: nowIso });
    if (dispatch && isRealDispatch(dispatch)) {
      // Un favori réel est conservé durablement en archive pour garantir sa disponibilité hors-ligne
      tx.objectStore(STORE_ARCHIVES).put({
        ...dispatch,
        isMock: false,
        provenance: 'archive',
        archivedAt: dispatch.archivedAt || nowIso,
        fetchedAt: dispatch.fetchedAt || nowIso,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Erreur ajout favori :', err);
    return false;
  }
}

export async function removeFavoriteFromIndexedDB(id: string): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_FAVORITES, 'readwrite');
    tx.objectStore(STORE_FAVORITES).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Erreur suppression favori :', err);
    return false;
  }
}

/**
 * Favoris isolés du mode Démonstration (`demo_favorites`).
 */
export async function getDemoFavoritesFromIndexedDB(): Promise<string[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    const db = await openNewsScopeDB();
    return await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DEMO_FAVORITES, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_DEMO_FAVORITES).getAllKeys();
      req.onsuccess = () => resolve(req.result.map(String));
    });
  } catch (err) {
    console.warn('[IndexedDB] Échec lecture favoris démo :', err);
    return [];
  }
}

export async function toggleDemoFavoriteInIndexedDB(id: string): Promise<string[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    const db = await openNewsScopeDB();
    const current = await getDemoFavoritesFromIndexedDB();
    const exists = current.includes(id);
    const tx = db.transaction(STORE_DEMO_FAVORITES, 'readwrite');
    if (exists) {
      tx.objectStore(STORE_DEMO_FAVORITES).delete(id);
    } else {
      tx.objectStore(STORE_DEMO_FAVORITES).put({ id, savedAt: new Date().toISOString() });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return exists ? current.filter((x) => x !== id) : [id, ...current];
  } catch (err) {
    console.warn('[IndexedDB] Erreur bascule favori démo :', err);
    return [];
  }
}

/**
 * Préréglages de filtres persistés (`presets`).
 */
export async function saveFilterPresetToIndexedDB(preset: SavedPreset): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_PRESETS, 'readwrite');
    tx.objectStore(STORE_PRESETS).put(preset);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Erreur sauvegarde préréglage :', err);
    return false;
  }
}

export async function getFilterPresetsFromIndexedDB(): Promise<SavedPreset[]> {
  if (!getIndexedDBFactory()) return [];
  try {
    const db = await openNewsScopeDB();
    const rows = await new Promise<SavedPreset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PRESETS, 'readonly');
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(STORE_PRESETS).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    });
    return rows.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } catch (err) {
    console.warn('[IndexedDB] Erreur lecture préréglages :', err);
    return [];
  }
}

export async function deleteFilterPresetFromIndexedDB(id: string): Promise<boolean> {
  if (!getIndexedDBFactory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_PRESETS, 'readwrite');
    tx.objectStore(STORE_PRESETS).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[IndexedDB] Erreur suppression préréglage :', err);
    return false;
  }
}

export async function purgeCacheOnly(): Promise<void> {
  if (!getIndexedDBFactory()) return;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(STORE_DISPATCHES, 'readwrite');
    tx.objectStore(STORE_DISPATCHES).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Erreur purge cache :', err);
  }
}

export async function clearAllIndexedDB(): Promise<void> {
  if (!getIndexedDBFactory()) return;
  try {
    const db = await openNewsScopeDB();
    const stores = [STORE_FAVORITES, STORE_DISPATCHES, STORE_ARCHIVES].filter((s) =>
      db.objectStoreNames.contains(s)
    );
    const tx = db.transaction(stores, 'readwrite');
    for (const s of stores) {
      tx.objectStore(s).clear();
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Erreur purge complète :', err);
  }
}

export async function getStorageDiagnostics(): Promise<{
  available: boolean;
  dbName: string;
  dbVersion: number;
  cachedCount: number;
  archivedCount: number;
  favoritesCount: number;
  demoFavoritesCount: number;
  presetsCount: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  readLatencyMs: number;
  error: string | null;
}> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!getIndexedDBFactory()) {
    return {
      available: false,
      dbName: DB_NAME,
      dbVersion: DB_VERSION,
      cachedCount: 0,
      archivedCount: 0,
      favoritesCount: 0,
      demoFavoritesCount: 0,
      presetsCount: 0,
      quotaBytes: null,
      usageBytes: null,
      readLatencyMs: 0,
      error: 'API IndexedDB absente dans cet environnement',
    };
  }

  try {
    const [cached, archived, favs, demoFavs, presets] = await Promise.all([
      getAllCachedDispatches(),
      getAllArchivedDispatches(),
      getAllIndexedDBFavorites(),
      getDemoFavoritesFromIndexedDB(),
      getFilterPresetsFromIndexedDB(),
    ]);

    let quotaBytes: number | null = null;
    let usageBytes: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
      } catch {
        // Ignore if blocked
      }
    }

    const elapsed = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
    );

    return {
      available: true,
      dbName: DB_NAME,
      dbVersion: DB_VERSION,
      cachedCount: cached.length,
      archivedCount: archived.length,
      favoritesCount: favs.length,
      demoFavoritesCount: demoFavs.length,
      presetsCount: presets.length,
      quotaBytes,
      usageBytes,
      readLatencyMs: elapsed,
      error: null,
    };
  } catch (err: any) {
    return {
      available: false,
      dbName: DB_NAME,
      dbVersion: DB_VERSION,
      cachedCount: 0,
      archivedCount: 0,
      favoritesCount: 0,
      demoFavoritesCount: 0,
      presetsCount: 0,
      quotaBytes: null,
      usageBytes: null,
      readLatencyMs: 0,
      error: err?.message || 'Erreur lecture IndexedDB',
    };
  }
}
