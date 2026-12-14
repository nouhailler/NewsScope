/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ActiveTab,
  Dispatch,
  FilterState,
  DataSourceMode,
  LiveFetchState,
  SavedPreset,
} from './types';
import { INITIAL_DISPATCHES } from './data/mockDispatches';
import {
  migrateLegacyLocalStorageFavorites,
  toggleRealFavorite,
  toggleDemoFavorite,
  getDemoFavoritesLocal,
  purgeAllFavorites,
  getOfflineMode,
  setOfflineMode,
  getDataMode,
  setDataMode,
  getLastLiveSyncTime,
  setLastLiveSyncTime,
} from './utils/storage';
import {
  getAllIndexedDBFavorites,
  getDemoFavoritesFromIndexedDB,
  getAllCachedDispatches,
  getAllArchivedDispatches,
  archiveDispatchInIndexedDB,
  unarchiveDispatchFromIndexedDB,
  removeDispatchFromCache,
  purgeCacheOnly,
  saveFilterPresetToIndexedDB,
  getFilterPresetsFromIndexedDB,
  deleteFilterPresetFromIndexedDB,
} from './utils/indexedDB';
import { fetchLiveGdeltDispatches } from './services/gdeltService';
import { loadLastFilters, saveLastFilters } from './utils/filterDefaults';

const AUTO_REFRESH_KEY = 'newsscope_auto_refresh';
export const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

function getAutoRefreshPref(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(AUTO_REFRESH_KEY) === 'true';
  } catch {
    return false;
  }
}
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { FluxDirectView } from './components/FluxDirectView';
import { DetailView } from './components/DetailView';
import { FavorisView } from './components/FavorisView';
import { FiltresView } from './components/FiltresView';
import { AProposView } from './components/AProposView';
import { JsonInspectorModal } from './components/JsonInspectorModal';
import { NetworkDiagnosticDrawer } from './components/NetworkDiagnosticDrawer';
import { AuditModal } from './components/AuditModal';

export default function App() {

  const [activeTab, setActiveTab] = useState<ActiveTab>('flux-direct');
  const [selectedDispatchId, setSelectedDispatchId] = useState<string | null>(null);
  const [realFavorites, setRealFavorites] = useState<string[]>([]);
  const [demoFavorites, setDemoFavorites] = useState<string[]>(getDemoFavoritesLocal());
  const [isOffline, setIsOfflineState] = useState<boolean>(getOfflineMode());
  const [dataMode, setDataModeState] = useState<DataSourceMode>(getDataMode());
  const [liveDispatches, setLiveDispatches] = useState<Dispatch[]>([]);
  const [cachedDispatches, setCachedDispatches] = useState<Dispatch[]>([]);
  const [archivedDispatches, setArchivedDispatches] = useState<Dispatch[]>([]);
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(getLastLiveSyncTime());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [liveState, setLiveState] = useState<LiveFetchState>(() => {
    const savedSync = getLastLiveSyncTime();
    const parsedSync = savedSync ? new Date(savedSync) : null;
    return {
      isLoading: false,
      connectionStatus: 'idle',
      lastFetchTime: null,
      lastSuccessfulSyncTime:
        parsedSync && !Number.isNaN(parsedSync.getTime()) ? parsedSync : null,
      lastResponseStatus: null,
      lastResponseTimeMs: null,
      lastError: null,
      errorCategory: null,
      endpointUsed: undefined,
      isProxy: undefined,
      rateLimited: false,
      retryAfterMs: null,
      cooldownUntil: null,
    };
  });

  const [activeModal, setActiveModal] = useState<
    'json-inspector' | 'network-diagnostic' | 'audit' | null
  >(null);

  // Derniers filtres appliqués restaurés (défaut : panel presse internationale, toutes langues)
  const [filters, setFilters] = useState<FilterState>(() => loadLastFilters());
  const [autoRefresh, setAutoRefreshState] = useState<boolean>(getAutoRefreshPref());

  const filtersRef = useRef<FilterState>(filters);
  filtersRef.current = filters;

  const activeRequestRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeRequestRef.current?.abort();
    };
  }, []);

  // Hydrate all persisted stores from IndexedDB (single source of truth)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await migrateLegacyLocalStorageFavorites();
        const [idbRealFavs, idbDemoFavs, idbCached, idbArchived, idbPresets] =
          await Promise.all([
            getAllIndexedDBFavorites(),
            getDemoFavoritesFromIndexedDB(),
            getAllCachedDispatches(),
            getAllArchivedDispatches(),
            getFilterPresetsFromIndexedDB(),
          ]);

        if (cancelled) return;
        setRealFavorites(idbRealFavs);
        if (idbDemoFavs.length > 0) {
          setDemoFavorites(idbDemoFavs);
        }
        setCachedDispatches(idbCached);
        setArchivedDispatches(idbArchived);
        setPresets(idbPresets);
      } catch (err) {
        console.warn('[App] Erreur hydratation IndexedDB :', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Real fetch from GDELT DOC 2.0 with request cancellation & stale response guard
  const executeLiveFetch = useCallback(
    async (activeFilters: FilterState, options: { bypassCooldown?: boolean } = {}) => {
      if (isOffline) {
        setLiveState((prev) => ({
          ...prev,
          isLoading: false,
          connectionStatus: 'idle',
          lastError: 'Mode hors-ligne actif. Interrogation réseau suspendue.',
        }));
        return;
      }

      if (activeRequestRef.current) {
        activeRequestRef.current.abort();
      }
      const controller = new AbortController();
      activeRequestRef.current = controller;

      setIsRefreshing(true);
      setLiveState((prev) => ({
        ...prev,
        isLoading: true,
        connectionStatus: 'loading',
        lastError: null,
        errorCategory: null,
      }));

      try {
        const res = await fetchLiveGdeltDispatches(activeFilters, undefined, {
          signal: controller.signal,
          bypassCooldown: options.bypassCooldown,
          // Attend la fin du délai GDELT (≤ 12 s) plutôt que d'afficher une erreur 429 locale
          waitForCooldown: true,
        });

        if (!isMountedRef.current || res.stale) {
          return;
        }

        const now = new Date();
        const nowIso = now.toISOString();

        setLiveState((prev) => ({
          isLoading: false,
          connectionStatus: res.connectionStatus,
          lastFetchTime: now,
          lastSuccessfulSyncTime: res.success ? now : prev.lastSuccessfulSyncTime,
          lastResponseStatus: res.httpStatus,
          lastResponseTimeMs: res.latencyMs,
          lastError: res.error,
          errorCategory: res.errorCategory ?? null,
          endpointUsed: res.endpointUsed,
          isProxy: res.isProxy,
          rateLimited: res.rateLimited,
          retryAfterMs: res.retryAfterMs ?? null,
          cooldownUntil: res.rateLimited
            ? Date.now() + (res.retryAfterMs || 5000)
            : null,
          queryWarnings: res.queryWarnings ?? [],
          lastQuery: res.query,
        }));

        if (res.success) {
          setLastLiveSyncTime(nowIso);
          setLastSyncTime(nowIso);
          setLiveDispatches(res.dispatches);
          if (res.dispatches.length > 0) {
            setSelectedDispatchId((prevId) =>
              prevId && res.dispatches.some((d) => d.id === prevId)
                ? prevId
                : res.dispatches[0].id
            );
            // Refresh local cache list after saveCacheBatchToIndexedDB completes
            getAllCachedDispatches()
              .then((cached) => {
                if (isMountedRef.current) setCachedDispatches(cached);
              })
              .catch(console.warn);
          }
        }
      } catch (err: any) {
        if (!isMountedRef.current || err?.name === 'AbortError') {
          return;
        }
        setLiveState((prev) => ({
          ...prev,
          isLoading: false,
          connectionStatus: 'network_error',
          lastError: err?.message || 'Erreur inattendue lors de la requête GDELT',
          errorCategory: 'NETWORK',
        }));
      } finally {
        if (isMountedRef.current && activeRequestRef.current === controller) {
          activeRequestRef.current = null;
          setIsRefreshing(false);
        }
      }
    },
    [isOffline]
  );

  // Initial / mode-switch fetch ONLY (never triggered on filter edits!)
  useEffect(() => {
    if (dataMode === 'live' && !isOffline) {
      executeLiveFetch(filtersRef.current);
    } else if (isOffline || dataMode === 'demo') {
      activeRequestRef.current?.abort();
      activeRequestRef.current = null;
      setIsRefreshing(false);
    }
  }, [dataMode, isOffline, executeLiveFetch]);

  // Scoped favorites (demo favorites strictly isolated from real favorites)
  const activeFavorites = dataMode === 'demo' && !isOffline ? demoFavorites : realFavorites;

  const handleToggleFavorite = async (id: string) => {
    const target = allDispatchesPool.find((d) => d.id === id);

    if (dataMode === 'demo' && !isOffline) {
      const updatedDemo = await toggleDemoFavorite(id);
      setDemoFavorites(updatedDemo);
      return;
    }

    if (target?.isMock || target?.provenance === 'demo') {
      return;
    }

    const updatedReal = await toggleRealFavorite(id, target);
    setRealFavorites(updatedReal);
    if (target && updatedReal.includes(id)) {
      const archived = await getAllArchivedDispatches();
      setArchivedDispatches(archived);
    }
  };

  const handleArchiveDispatch = async (dispatch: Dispatch) => {
    if (dispatch.isMock || dispatch.provenance === 'demo') return;
    const saved = await archiveDispatchInIndexedDB(dispatch);
    if (saved) {
      const archived = await getAllArchivedDispatches();
      setArchivedDispatches(archived);
    }
  };

  const handleUnarchiveDispatch = async (id: string) => {
    const ok = await unarchiveDispatchFromIndexedDB(id);
    if (ok) {
      const archived = await getAllArchivedDispatches();
      setArchivedDispatches(archived);
    }
  };

  const handleRemoveFromCache = async (id: string): Promise<boolean> => {
    const ok = await removeDispatchFromCache(id);
    if (ok) {
      const cached = await getAllCachedDispatches();
      setCachedDispatches(cached);
    }
    return ok;
  };

  const handlePurgeCacheOnly = async () => {
    await purgeCacheOnly();
    setCachedDispatches([]);
  };

  const handlePurgeAllFavorites = async () => {
    await purgeAllFavorites();
    setRealFavorites([]);
    setCachedDispatches([]);
    setArchivedDispatches([]);
  };

  const handleSavePreset = async (name: string, presetFilters: FilterState): Promise<SavedPreset> => {
    const preset: SavedPreset = {
      id: `preset_${Date.now()}`,
      name: name.trim() || `Veille ${new Date().toLocaleDateString('fr-FR')}`,
      filters: presetFilters,
      savedAt: new Date().toISOString(),
    };
    await saveFilterPresetToIndexedDB(preset);
    const all = await getFilterPresetsFromIndexedDB();
    setPresets(all);
    return preset;
  };

  const handleDeletePreset = async (id: string) => {
    await deleteFilterPresetFromIndexedDB(id);
    const all = await getFilterPresetsFromIndexedDB();
    setPresets(all);
  };

  const handleToggleOffline = () => {
    const next = !isOffline;
    setIsOfflineState(next);
    setOfflineMode(next);
  };

  const handleToggleDataMode = () => {
    const next: DataSourceMode = dataMode === 'live' ? 'demo' : 'live';
    setDataModeState(next);
    setDataMode(next);
    setSelectedDispatchId(null);
  };

  // Rafraîchissement automatique (toutes les 5 min, onglet visible, mode live en ligne)
  useEffect(() => {
    if (!autoRefresh || dataMode !== 'live' || isOffline) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (activeRequestRef.current) return;
      executeLiveFetch(filtersRef.current);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoRefresh, dataMode, isOffline, executeLiveFetch]);

  const handleToggleAutoRefresh = () => {
    setAutoRefreshState((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem(AUTO_REFRESH_KEY, String(next));
      } catch {
        // ignoré
      }
      return next;
    });
  };

  const applyFiltersAndFetch = (target: FilterState) => {
    setFilters(target);
    saveLastFilters(target);
    if (dataMode === 'live' && !isOffline) {
      executeLiveFetch(target);
    }
  };

  // Élargit le périmètre quand le flux est vide : agences → presse → toutes sources, sans filtre de langue
  const handleWidenSources = () => {
    const scope = filters.sourceScope ?? 'press';
    const widened: FilterState = {
      ...filters,
      sourceScope: scope === 'agencies' ? 'press' : 'all',
      excludeThirdParty: false,
      language: 'ALL',
      timeWindow: filters.timeWindow === '6h' || filters.timeWindow === '24h' ? '3d' : filters.timeWindow,
    };
    applyFiltersAndFetch(widened);
  };

  const handleRefresh = () => {
    if (isOffline) return;
    if (dataMode === 'live') {
      executeLiveFetch(filters);
    } else {
      // In demo mode, re-apply filters without fake delays
      setSelectedDispatchId(null);
    }
  };

  const handleSelectDispatch = (id: string) => {
    setSelectedDispatchId(id);
    setActiveTab('detail');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  // Strict data separation by mode (zero fallback to INITIAL_DISPATCHES in live or offline)
  const activeDispatches: Dispatch[] = React.useMemo(() => {
    if (isOffline) {
      const offlineMap = new Map<string, Dispatch>();
      // Archives first so provenance 'archive' takes precedence over transient 'cache'
      for (const d of archivedDispatches) {
        if (!d.isMock && d.provenance !== 'demo') {
          offlineMap.set(d.id, d);
        }
      }
      for (const d of cachedDispatches) {
        if (!d.isMock && d.provenance !== 'demo' && !offlineMap.has(d.id)) {
          offlineMap.set(d.id, d);
        }
      }
      return Array.from(offlineMap.values());
    }
    if (dataMode === 'live') {
      if (filters.excludeThirdParty) {
        return liveDispatches.filter((d) => d.isCanonical);
      }
      return liveDispatches;
    }
    return INITIAL_DISPATCHES;
  }, [isOffline, dataMode, liveDispatches, cachedDispatches, archivedDispatches, filters.excludeThirdParty]);

  // Selected dispatch for DetailView (NEVER falls back to INITIAL_DISPATCHES in live/offline)
  const currentDispatch = React.useMemo(() => {
    if (selectedDispatchId) {
      const fromActive = activeDispatches.find((d) => d.id === selectedDispatchId);
      if (fromActive) return fromActive;
      if (isOffline || dataMode === 'live') {
        const fromArchived = archivedDispatches.find(
          (d) => d.id === selectedDispatchId && !d.isMock
        );
        if (fromArchived) return fromArchived;
      }
    }
    return activeDispatches[0] || null;
  }, [activeDispatches, archivedDispatches, selectedDispatchId, isOffline, dataMode]);

  // Pool for FavorisView (demo vs real strictly isolated)
  const allDispatchesPool = React.useMemo(() => {
    const map = new Map<string, Dispatch>();
    if (dataMode === 'demo' && !isOffline) {
      INITIAL_DISPATCHES.forEach((d) => map.set(d.id, d));
      return Array.from(map.values());
    }
    archivedDispatches.forEach((d) => {
      if (!d.isMock && d.provenance !== 'demo') map.set(d.id, d);
    });
    cachedDispatches.forEach((d) => {
      if (!d.isMock && d.provenance !== 'demo' && !map.has(d.id)) map.set(d.id, d);
    });
    liveDispatches.forEach((d) => {
      if (!d.isMock && d.provenance !== 'demo' && !map.has(d.id)) map.set(d.id, d);
    });
    return Array.from(map.values());
  }, [dataMode, isOffline, archivedDispatches, cachedDispatches, liveDispatches]);

  // Keyboard shortcut support (ESC closes modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeModal) {
          setActiveModal(null);
        } else if (activeTab === 'detail') {
          setActiveTab('flux-direct');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, activeTab]);

  return (
    <div className="min-h-screen bg-[#0b1326] text-[#dae2fd] font-['Source_Serif_4'] flex flex-col selection:bg-[#38bdf8] selection:text-[#004965]">
      <Header
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo?.({ top: 0, behavior: 'smooth' });
        }}
        favoritesCount={activeFavorites.length}
        isOffline={isOffline}
        onToggleOffline={handleToggleOffline}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onOpenDiagnostic={() => setActiveModal('network-diagnostic')}
        dataMode={dataMode}
        onToggleDataMode={handleToggleDataMode}
        liveState={liveState}
        lastSyncTime={lastSyncTime}
      />

      <main className="flex-1 w-full pt-28 pb-16 min-h-screen">
        {activeTab === 'flux-direct' && (
          <FluxDirectView
            dispatches={activeDispatches}
            favorites={activeFavorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectDispatch={handleSelectDispatch}
            onOpenDiagnostic={() => setActiveModal('network-diagnostic')}
            isOffline={isOffline}
            onRefresh={handleRefresh}
            isRefreshing={isRefreshing}
            dataMode={dataMode}
            onToggleDataMode={handleToggleDataMode}
            liveState={liveState}
            lastSyncTime={lastSyncTime}
            cachedCount={cachedDispatches.length}
            archivedCount={archivedDispatches.length}
            rawLiveCount={liveDispatches.length}
            excludeThirdParty={filters.excludeThirdParty}
            sourceScope={filters.sourceScope ?? 'press'}
            onWidenSources={handleWidenSources}
            autoRefresh={autoRefresh}
            onToggleAutoRefresh={handleToggleAutoRefresh}
            onDisableStrictFilter={() => {
              // Filtre purement client : pas de nouvelle requête réseau
              const next = { ...filters, excludeThirdParty: false };
              setFilters(next);
              saveLastFilters(next);
            }}
          />
        )}

        {activeTab === 'detail' && (
          <DetailView
            dispatch={currentDispatch}
            isFavorite={currentDispatch ? activeFavorites.includes(currentDispatch.id) : false}
            isArchived={
              currentDispatch
                ? archivedDispatches.some((a) => a.id === currentDispatch.id)
                : false
            }
            onToggleFavorite={() => currentDispatch && handleToggleFavorite(currentDispatch.id)}
            onArchive={handleArchiveDispatch}
            onUnarchive={handleUnarchiveDispatch}
            onRemoveFromCache={handleRemoveFromCache}
            onBack={() => setActiveTab('flux-direct')}
            onOpenJsonInspector={() => setActiveModal('json-inspector')}
            onGoToFavorites={() => setActiveTab('favoris')}
          />
        )}

        {activeTab === 'favoris' && (
          <FavorisView
            allDispatches={allDispatchesPool}
            favoriteIds={activeFavorites}
            archivedDispatches={archivedDispatches}
            cachedDispatches={cachedDispatches}
            dataMode={dataMode}
            isOffline={isOffline}
            onToggleFavorite={handleToggleFavorite}
            onSelectDispatch={handleSelectDispatch}
            onOpenJsonInspector={() => setActiveModal('json-inspector')}
            onPurgeCacheOnly={handlePurgeCacheOnly}
            onPurgeAll={handlePurgeAllFavorites}
          />
        )}

        {activeTab === 'filtres' && (
          <FiltresView
            filters={filters}
            activeDispatches={activeDispatches}
            presets={presets}
            onUpdateFilters={(updated) => setFilters(updated)}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
            onApply={(applied) => {
              const target = applied || filters;
              applyFiltersAndFetch(target);
              setActiveTab('flux-direct');
              window.scrollTo?.({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'a-propos' && (
          <AProposView
            onOpenAuditModal={() => setActiveModal('audit')}
            favoritesCount={realFavorites.length}
            liveState={liveState}
            isOffline={isOffline}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo?.({ top: 0, behavior: 'smooth' });
        }}
        favoritesCount={activeFavorites.length}
      />

      {activeModal === 'json-inspector' && currentDispatch && (
        <JsonInspectorModal
          dispatch={currentDispatch}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'network-diagnostic' && (
        <NetworkDiagnosticDrawer
          isOpen={true}
          onClose={() => setActiveModal(null)}
          favoritesCount={realFavorites.length}
          cachedCount={cachedDispatches.length}
          archivedCount={archivedDispatches.length}
          liveState={liveState}
          isOffline={isOffline}
          dataMode={dataMode}
          dispatches={liveDispatches}
        />
      )}

      {activeModal === 'audit' && (
        <AuditModal isOpen={true} onClose={() => setActiveModal(null)} />
      )}
    </div>
  );
}
