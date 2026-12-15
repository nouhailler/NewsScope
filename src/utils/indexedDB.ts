/**
 * Stockage local IndexedDB (base `NewsScope`, version 1) :
 * - `dispatches` : cache des articles reçus (24 h, 300 entrées au plus) pour la lecture hors-ligne ;
 * - `archives`   : articles conservés sans expiration (dont tous les favoris) ;
 * - `favorites`  : identifiants des favoris.
 *
 * L'ancienne base de l'ancienne version (`NewsScope_v1`), dont le format est incompatible, est supprimée.
 */

import type { Dispatch } from '../types';

const DB_NAME = 'NewsScope';
const DB_VERSION = 1;
const LEGACY_DB_NAME = 'NewsScope_v1';
const STORE_CACHE = 'dispatches';
const STORE_ARCHIVES = 'archives';
const STORE_FAVORITES = 'favorites';

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_CACHE_ENTRIES = 300;

let dbPromise: Promise<IDBDatabase> | null = null;

export function resetDbPromiseForTests(): void {
  dbPromise = null;
}

function factory(): IDBFactory | null {
  return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null;
}

export function openNewsScopeDB(): Promise<IDBDatabase> {
  const idb = factory();
  if (!idb) return Promise.reject(new Error('IndexedDB non disponible'));
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [STORE_CACHE, STORE_ARCHIVES, STORE_FAVORITES]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      try {
        idb.deleteDatabase(LEGACY_DB_NAME);
      } catch {
        // sans importance
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
    };
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getAll<T>(store: string): Promise<T[]> {
  const db = await openNewsScopeDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
    req.onerror = () => reject(req.error);
  });
}

/** Exécute une écriture ; renvoie false (sans lever) si IndexedDB est indisponible ou en erreur */
async function write(stores: string[], fn: (tx: IDBTransaction) => void): Promise<boolean> {
  if (!factory()) return false;
  try {
    const db = await openNewsScopeDB();
    const tx = db.transaction(stores, 'readwrite');
    fn(tx);
    await done(tx);
    return true;
  } catch (err) {
    console.warn('[IndexedDB] écriture impossible :', err);
    return false;
  }
}

async function readSafe<T>(store: string): Promise<T[]> {
  if (!factory()) return [];
  try {
    return await getAll<T>(store);
  } catch (err) {
    console.warn('[IndexedDB] lecture impossible :', err);
    return [];
  }
}

const time = (iso?: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/** Enregistre les articles reçus dans le cache, puis applique l'expiration et le plafond */
export async function saveCacheBatch(items: Dispatch[], now: number = Date.now()): Promise<number> {
  if (items.length === 0) return 0;
  const nowIso = new Date(now).toISOString();
  const ok = await write([STORE_CACHE], (tx) => {
    const store = tx.objectStore(STORE_CACHE);
    for (const d of items) store.put({ ...d, provenance: 'cache', cachedAt: nowIso });
  });
  if (!ok) return 0;
  await pruneCache(now);
  return items.length;
}

export async function pruneCache(now: number = Date.now()): Promise<number> {
  const all = await readSafe<Dispatch>(STORE_CACHE);
  const fresh = all
    .filter((d) => now - time(d.cachedAt) <= CACHE_TTL_MS)
    .sort((a, b) => time(b.publishedAt) - time(a.publishedAt));
  const keep = new Set(fresh.slice(0, MAX_CACHE_ENTRIES).map((d) => d.id));
  const toDelete = all.filter((d) => !keep.has(d.id)).map((d) => d.id);
  if (toDelete.length > 0) {
    await write([STORE_CACHE], (tx) => toDelete.forEach((id) => tx.objectStore(STORE_CACHE).delete(id)));
  }
  return toDelete.length;
}

export async function getCachedDispatches(now: number = Date.now()): Promise<Dispatch[]> {
  const rows = await readSafe<Dispatch>(STORE_CACHE);
  return rows
    .filter((d) => now - time(d.cachedAt) <= CACHE_TTL_MS)
    .map((d) => ({ ...d, provenance: 'cache' as const }))
    .sort((a, b) => time(b.publishedAt) - time(a.publishedAt));
}

export async function getArchivedDispatches(): Promise<Dispatch[]> {
  const rows = await readSafe<Dispatch>(STORE_ARCHIVES);
  return rows
    .map((d) => ({ ...d, provenance: 'archive' as const }))
    .sort((a, b) => time(b.archivedAt) - time(a.archivedAt));
}

export function archiveDispatch(d: Dispatch): Promise<boolean> {
  const record = { ...d, provenance: 'archive' as const, archivedAt: d.archivedAt ?? new Date().toISOString() };
  return write([STORE_ARCHIVES], (tx) => tx.objectStore(STORE_ARCHIVES).put(record));
}

export function unarchiveDispatch(id: string): Promise<boolean> {
  return write([STORE_ARCHIVES], (tx) => tx.objectStore(STORE_ARCHIVES).delete(id));
}

export async function getFavoriteIds(): Promise<string[]> {
  const rows = await readSafe<{ id: string; savedAt: string }>(STORE_FAVORITES);
  return rows.sort((a, b) => time(b.savedAt) - time(a.savedAt)).map((r) => r.id);
}

/**
 * Ajoute ou retire un favori. Un favori ajouté est aussi archivé, pour rester lisible hors-ligne.
 * Renvoie la liste à jour des identifiants favoris.
 */
export async function toggleFavorite(id: string, dispatch?: Dispatch): Promise<string[]> {
  const current = await getFavoriteIds();
  if (current.includes(id)) {
    await write([STORE_FAVORITES], (tx) => tx.objectStore(STORE_FAVORITES).delete(id));
    return current.filter((x) => x !== id);
  }
  const nowIso = new Date().toISOString();
  const ok = await write([STORE_FAVORITES, STORE_ARCHIVES], (tx) => {
    tx.objectStore(STORE_FAVORITES).put({ id, savedAt: nowIso });
    if (dispatch) {
      tx.objectStore(STORE_ARCHIVES).put({ ...dispatch, provenance: 'archive', archivedAt: dispatch.archivedAt ?? nowIso });
    }
  });
  return ok ? [id, ...current] : current;
}

export function purgeCache(): Promise<boolean> {
  return write([STORE_CACHE], (tx) => tx.objectStore(STORE_CACHE).clear());
}

export function purgeAll(): Promise<boolean> {
  return write([STORE_CACHE, STORE_ARCHIVES, STORE_FAVORITES], (tx) => {
    tx.objectStore(STORE_CACHE).clear();
    tx.objectStore(STORE_ARCHIVES).clear();
    tx.objectStore(STORE_FAVORITES).clear();
  });
}
