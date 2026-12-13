import { Dispatch } from '../types';
import {
  addFavoriteToIndexedDB,
  removeFavoriteFromIndexedDB,
  clearAllIndexedDB,
  getAllIndexedDBFavorites,
  getDemoFavoritesFromIndexedDB,
  toggleDemoFavoriteInIndexedDB,
  archiveDispatchInIndexedDB,
} from './indexedDB';

const LEGACY_FAVORITES_KEY = 'newsscope_favorites_v1';
const DEMO_FAVORITES_KEY = 'newsscope_demo_favorites_v1';
const OFFLINE_KEY = 'newsscope_offline_mode';
const DATA_MODE_KEY = 'newsscope_data_mode';
const LAST_LIVE_SYNC_KEY = 'newsscope_last_live_sync';

/**
 * Nettoyeur d'URL : Supprime les traceurs marketing et publicitaires
 */
export function sanitizeUrl(rawUrl: string): { cleanedUrl: string; removedCount: number } {
  try {
    const url = new URL(rawUrl);
    const trackingParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
      'cmpid',
      'taid',
      'ref',
      'source',
      'igshid',
    ];

    let removedCount = 0;
    trackingParams.forEach((param) => {
      if (url.searchParams.has(param)) {
        url.searchParams.delete(param);
        removedCount++;
      }
    });

    return {
      cleanedUrl: url.toString(),
      removedCount,
    };
  } catch {
    return {
      cleanedUrl: rawUrl,
      removedCount: 0,
    };
  }
}

/**
 * Migration non destructive des anciens favoris éventuellement stockés dans localStorage
 * vers IndexedDB (séparation stricte entre IDs réels et IDs de démonstration).
 */
export async function migrateLegacyLocalStorageFavorites(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(LEGACY_FAVORITES_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const existingReal = await getAllIndexedDBFavorites();
      const existingDemo = await getDemoFavoritesFromIndexedDB();

      for (const id of parsed) {
        if (typeof id !== 'string') continue;
        if (id.startsWith('doc_')) {
          if (!existingDemo.includes(id)) {
            await toggleDemoFavoriteInIndexedDB(id);
          }
        } else if (!existingReal.includes(id)) {
          await addFavoriteToIndexedDB(id);
        }
      }
    }
    window.localStorage.removeItem(LEGACY_FAVORITES_KEY);
  } catch (err) {
    console.warn('[Storage] Échec migration favoris legacy :', err);
  }
}

/**
 * Compatibilité API / tests unitaires (localStorage léger)
 */
export function getStoredFavorites(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LEGACY_FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Environnement restreint ou localStorage désactivé
  }
  return [];
}

export function saveStoredFavorites(ids: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LEGACY_FAVORITES_KEY, JSON.stringify(ids));
  } catch (e) {
    console.warn('Storage write error:', e);
  }
}

/**
 * Bascule un favori réel (IndexedDB est la source de vérité unique).
 * Refuse toute donnée de démonstration (`isMock: true` ou `provenance === 'demo'`).
 */
export async function toggleRealFavorite(id: string, dispatch?: Dispatch): Promise<string[]> {
  if (dispatch && (dispatch.isMock || dispatch.provenance === 'demo')) {
    return getAllIndexedDBFavorites();
  }
  const current = await getAllIndexedDBFavorites();
  if (current.includes(id)) {
    await removeFavoriteFromIndexedDB(id);
    return current.filter((x) => x !== id);
  } else {
    const ok = await addFavoriteToIndexedDB(id, dispatch);
    if (ok && dispatch) {
      await archiveDispatchInIndexedDB(dispatch);
    }
    return ok ? [id, ...current] : current;
  }
}

/**
 * Bascule un favori isolé en Mode Démonstration (jamais écrit dans les stores réels).
 */
export async function toggleDemoFavorite(id: string): Promise<string[]> {
  const updated = await toggleDemoFavoriteInIndexedDB(id);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DEMO_FAVORITES_KEY, JSON.stringify(updated));
    }
  } catch {
    // silence
  }
  return updated;
}

export function getDemoFavoritesLocal(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(DEMO_FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // silence
  }
  return [];
}

export async function toggleFavorite(id: string, dispatch?: Dispatch): Promise<string[]> {
  if (dispatch && (dispatch.isMock || dispatch.provenance === 'demo')) {
    return toggleDemoFavorite(id);
  }
  return toggleRealFavorite(id, dispatch);
}

export function toggleFavoriteId(id: string, dispatch?: Dispatch): string[] {
  const current = getStoredFavorites();
  let next: string[];
  if (current.includes(id)) {
    next = current.filter((x) => x !== id);
    removeFavoriteFromIndexedDB(id).catch((err) => console.warn('[IndexedDB] remove error:', err));
  } else {
    next = [id, ...current];
    if (!dispatch || (!dispatch.isMock && dispatch.provenance !== 'demo')) {
      addFavoriteToIndexedDB(id, dispatch).catch((err) => console.warn('[IndexedDB] add error:', err));
    }
  }
  saveStoredFavorites(next);
  return next;
}

export async function purgeAllFavorites(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_FAVORITES_KEY);
    }
  } catch {
    // silence
  }
  await clearAllIndexedDB();
}

/**
 * Calcule la taille réelle (en octets UTF-8 sérialisés) des dépêches fournies.
 */
export function calculateStorageSize(dispatches: Dispatch[]): string {
  if (dispatches.length === 0) return '0 Ko (Cache vide)';
  try {
    const json = JSON.stringify(dispatches);
    const bytes =
      typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).length : json.length;
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${kb} Ko alloués`;
  } catch {
    return 'Taille non mesurable';
  }
}

export function buildFavoritesExportPayload(dispatches: Dispatch[]) {
  return {
    schema: 'NewsScope_v2',
    exported_at: new Date().toISOString(),
    total_items: dispatches.length,
    storage_engine: 'IndexedDB / NewsScope_v1 (v2, local souverain, non-chiffré)',
    integrity_note:
      'Dépêches exportées au format JSON RFC 8259 avec provenance explicite, empreinte SHA-256 et URL assainie.',
    dispatches: dispatches.map((d) => ({
      id: d.id,
      is_mock: d.isMock,
      provenance: d.provenance,
      gkg_id: d.gkgId,
      agency: d.agencyLabel,
      source_domain: d.sourceDomain || d.thirdPartySource || 'domaine-inconnu',
      title: d.title,
      timestamp: d.timestamp,
      utc_time: d.utcTime,
      fetched_at: d.fetchedAt ?? null,
      cached_at: d.cachedAt ?? null,
      archived_at: d.archivedAt ?? null,
      canonical_url: d.canonicalUrl,
      cleaned_url: d.cleanedUrl,
      sha256_hash: d.sha256,
      sentiment_score: d.sentimentScore ?? null,
      thematic_tags: d.thematicTags,
      status: d.isCanonical
        ? 'VALIDATED_CANONICAL'
        : d.isThirdPartyMention
        ? 'SYNDICATED_MENTION'
        : 'UNVERIFIED_PROVENANCE',
    })),
  };
}

export function exportFavoritesAsJson(dispatches: Dispatch[]): string {
  const payload = buildFavoritesExportPayload(dispatches);
  const serialized = JSON.stringify(payload, null, 2);
  const filename = `newsscope-favoris-${new Date().toISOString().slice(0, 10)}.json`;

  if (typeof document !== 'undefined') {
    const blob = new Blob([serialized], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return filename;
}

export function exportAuditReportMarkdown(): void {
  const md = `# NewsScope — Rapport d'Architecture & Provenance
Version: 2.0 · PWA Cloudflare Pages & Node.js
Protocole: OpenWire-256
Date de génération: ${new Date().toISOString()}

---

## 1. Méthodologie d'Ingestion & Requêtage GDELT DOC 2.0
- **Point de terminaison proxy :** \`/api/gdelt\` (Express \`server.ts\` en Node.js ou \`functions/api/gdelt.ts\` sur Cloudflare Pages)
- **Source amont :** \`https://api.gdeltproject.org/api/v2/doc/doc\`
- **Provenance stricte :** Distinction explicite \`live\`, \`cache\` (TTL 24h), \`archive\` (conservation durable) et \`demo\` (données synthétiques isolées).
- **Hygiène URL :** Décapage automatique des balises publicitaires (\`utm_*\`, \`cmpid\`, \`fbclid\`, \`taid\`, \`gclid\`).

## 2. Déontologie, Droits Voisins & Copyright
- **Directive européenne 2019/790 :** Seuls les titres publics, métadonnées et extraits indexés par GDELT sont affichés.
- **Zéro contournement de paywall :** Redirection systématique vers la source originale via lien assaini.

## 3. Stockage Souverain & Confidentialité
- **Base locale :** \`IndexedDB\` (\`NewsScope_v1\`, schéma v2 : \`dispatches\`, \`archives\`, \`favorites\`, \`demo_favorites\`, \`presets\`).
- **Préférences légères :** \`localStorage\` uniquement pour le mode actif (\`live\` / \`demo\`), le mode hors-ligne et l'horodatage de dernière synchro.
- **Cookies & Tracking :** 0 cookie, 0 traceur analytics tiers.
`;

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `newsscope-architecture-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getOfflineMode(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setOfflineMode(value: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(OFFLINE_KEY, String(value));
  } catch (e) {
    console.warn('Storage error:', e);
  }
}

export function getDataMode(): 'live' | 'demo' {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'live';
    const mode = window.localStorage.getItem(DATA_MODE_KEY);
    if (mode === 'live' || mode === 'demo') return mode;
  } catch {
    // fallback
  }
  return 'live';
}

export function setDataMode(mode: 'live' | 'demo'): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(DATA_MODE_KEY, mode);
  } catch (e) {
    console.warn('Storage error:', e);
  }
}

export function getLastLiveSyncTime(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(LAST_LIVE_SYNC_KEY);
  } catch {
    return null;
  }
}

export function setLastLiveSyncTime(isoString: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LAST_LIVE_SYNC_KEY, isoString);
  } catch {
    // silence
  }
}
