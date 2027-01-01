/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveTab, Dispatch, FeedState, FilterState } from './types';
import { fetchAllNews } from './services/newsService';
import { retryDelayMs, toFeedError } from './services/newsError';
import { loadCustomFeeds, saveCustomFeeds } from './utils/customFeeds';
import type { FeedSource } from '../shared/feeds';
import { applySourceFilters, loadLastFilters, saveLastFilters } from './utils/filterDefaults';
import { getAutoRefresh, getOfflineMode, setAutoRefresh, setOfflineMode } from './utils/storage';
import {
  archiveDispatch,
  getArchivedDispatches,
  getCachedDispatches,
  getFavoriteIds,
  purgeAll,
  purgeCache,
  saveCacheBatch,
  toggleFavorite,
  unarchiveDispatch,
} from './utils/indexedDB';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { FluxDirectView } from './components/FluxDirectView';
import { DetailView } from './components/DetailView';
import { FavorisView } from './components/FavorisView';
import { SourcesView } from './components/SourcesView';
import { AProposView } from './components/AProposView';

export const AUTO_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('flux-direct');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(getOfflineMode());
  const [autoRefresh, setAutoRefreshState] = useState<boolean>(getAutoRefresh());
  const [filters, setFilters] = useState<FilterState>(() => loadLastFilters());
  const [customFeeds, setCustomFeeds] = useState<FeedSource[]>(() => loadCustomFeeds());
  const customFeedsRef = useRef(customFeeds);
  customFeedsRef.current = customFeeds;

  const [liveDispatches, setLiveDispatches] = useState<Dispatch[]>([]);
  const [cachedDispatches, setCachedDispatches] = useState<Dispatch[]>([]);
  const [archivedDispatches, setArchivedDispatches] = useState<Dispatch[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [feed, setFeed] = useState<FeedState>({
    isLoading: false,
    error: null,
    failure: null,
    nextRetryAt: null,
    sources: [],
    lastSyncTime: null,
  });

  const requestRef = useRef<AbortController | null>(null);

  // Lecture du stockage local au démarrage
  useEffect(() => {
    let cancelled = false;
    Promise.all([getFavoriteIds(), getCachedDispatches(), getArchivedDispatches()])
      .then(([favs, cached, archived]) => {
        if (cancelled) return;
        setFavoriteIds(favs);
        setCachedDispatches(cached);
        setArchivedDispatches(archived);
      })
      .catch((err) => console.warn('[App] lecture du stockage local impossible :', err));
    return () => {
      cancelled = true;
      requestRef.current?.abort();
    };
  }, []);

  const refresh = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    // L'erreur précédente reste affichée pendant l'essai : seul son résultat la remplace
    setFeed((f) => ({ ...f, isLoading: true, nextRetryAt: null }));
    try {
      const res = await fetchAllNews(customFeedsRef.current, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setLiveDispatches(res.dispatches);
      setFeed({
        isLoading: false,
        error: null,
        failure: null,
        nextRetryAt: null,
        sources: res.sources,
        lastSyncTime: new Date(),
      });
      await saveCacheBatch(res.dispatches);
      setCachedDispatches(await getCachedDispatches());
    } catch (err) {
      if (controller.signal.aborted) return;
      const error = toFeedError(err);
      const lastAt = new Date();
      setFeed((f) => {
        const attempts = (f.failure?.attempts ?? 0) + 1;
        const delay = retryDelayMs(error, attempts);
        return {
          ...f,
          isLoading: false,
          error,
          failure: { attempts, since: f.failure?.since ?? lastAt, lastAt },
          nextRetryAt: delay === null ? null : new Date(lastAt.getTime() + delay),
        };
      });
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, []);

  // Premier chargement, et à chaque retour en ligne
  useEffect(() => {
    if (!isOffline) refresh();
    else requestRef.current?.abort();
  }, [isOffline, refresh]);

  // Après un échec passager : nouvel essai à l'heure annoncée (ou au retour sur l'onglet), et dès que le réseau revient
  const { nextRetryAt } = feed;
  useEffect(() => {
    if (!nextRetryAt || isOffline) return;
    const retryIfDue = () => {
      // Marge d'une seconde : un minuteur peut se déclencher très légèrement en avance
      if (document.visibilityState === 'visible' && Date.now() >= nextRetryAt.getTime() - 1000) refresh();
    };
    const id = setTimeout(retryIfDue, Math.max(0, nextRetryAt.getTime() - Date.now()));
    const onOnline = () => refresh();
    document.addEventListener('visibilitychange', retryIfDue);
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', retryIfDue);
      window.removeEventListener('online', onOnline);
    };
  }, [nextRetryAt, isOffline, refresh]);

  // Actualisation automatique (onglet visible uniquement)
  useEffect(() => {
    if (!autoRefresh || isOffline) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible' && !requestRef.current) refresh();
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoRefresh, isOffline, refresh]);

  // Articles affichés : flux en direct, ou stockage local hors-ligne ; puis réglages de sources
  const visibleDispatches = useMemo(() => {
    let pool: Dispatch[] = liveDispatches;
    if (isOffline) {
      const map = new Map<string, Dispatch>();
      for (const d of [...archivedDispatches, ...cachedDispatches]) if (!map.has(d.id)) map.set(d.id, d);
      pool = [...map.values()];
    }
    return applySourceFilters(pool, filters);
  }, [isOffline, liveDispatches, cachedDispatches, archivedDispatches, filters]);

  // Tous les articles connus, pour retrouver un favori ou l'article ouvert
  const knownDispatches = useMemo(() => {
    const map = new Map<string, Dispatch>();
    for (const d of [...archivedDispatches, ...liveDispatches, ...cachedDispatches]) if (!map.has(d.id)) map.set(d.id, d);
    return [...map.values()];
  }, [archivedDispatches, liveDispatches, cachedDispatches]);

  const current = useMemo(
    () => (selectedId ? knownDispatches.find((d) => d.id === selectedId) ?? null : null),
    [knownDispatches, selectedId]
  );

  const handleToggleFavorite = async (id: string) => {
    const target = knownDispatches.find((d) => d.id === id);
    setFavoriteIds(await toggleFavorite(id, target));
    setArchivedDispatches(await getArchivedDispatches());
  };

  const handleArchive = async (d: Dispatch) => {
    await archiveDispatch(d);
    setArchivedDispatches(await getArchivedDispatches());
  };

  const handleUnarchive = async (id: string) => {
    await unarchiveDispatch(id);
    setArchivedDispatches(await getArchivedDispatches());
  };

  const handleFiltersChange = (next: FilterState) => {
    setFilters(next);
    saveLastFilters(next);
  };

  // Ajout / retrait / langue d'un flux personnel : on mémorise puis on relit les flux
  const handleCustomFeedsChange = (next: FeedSource[]) => {
    const ids = new Set(next.map((f) => f.id));
    const removed = customFeeds.filter((f) => !ids.has(f.id)).map((f) => f.id);
    customFeedsRef.current = next;
    setCustomFeeds(next);
    saveCustomFeeds(next);
    if (removed.length) {
      const gone = new Set(removed);
      setLiveDispatches((list) => list.filter((d) => !gone.has(d.sourceId)));
      setFeed((f) => ({ ...f, sources: f.sources.filter((s) => !gone.has(s.id)) }));
      if (filters.hiddenSources.some((id) => gone.has(id))) {
        handleFiltersChange({ ...filters, hiddenSources: filters.hiddenSources.filter((id) => !gone.has(id)) });
      }
    }
    if (!isOffline) refresh();
  };

  const goTo = (tab: ActiveTab) => {
    setActiveTab(tab);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const handleSelect = (id: string) => {
    setSelectedId(id);
    goTo('detail');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeTab === 'detail') setActiveTab('flux-direct');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab]);

  return (
    <div className="min-h-screen bg-surface text-on-surface font-serif flex flex-col">
      <Header
        onTabChange={goTo}
        isOffline={isOffline}
        onToggleOffline={() => {
          setIsOffline(!isOffline);
          setOfflineMode(!isOffline);
        }}
        feed={feed}
      />

      <main className="flex-1 w-full pt-[calc(3.5rem+env(safe-area-inset-top,0px)+1rem)] pb-16 lg:pb-4 min-h-screen">
        {activeTab === 'flux-direct' && (
          <FluxDirectView
            dispatches={visibleDispatches}
            favorites={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSelectDispatch={handleSelect}
            isOffline={isOffline}
            onRefresh={refresh}
            feed={feed}
            cachedCount={cachedDispatches.length}
            archivedCount={archivedDispatches.length}
            autoRefresh={autoRefresh}
            onToggleAutoRefresh={() => {
              setAutoRefreshState(!autoRefresh);
              setAutoRefresh(!autoRefresh);
            }}
            onOpenSources={() => goTo('sources')}
          />
        )}

        {activeTab === 'detail' && (
          <DetailView
            dispatch={current}
            isFavorite={current ? favoriteIds.includes(current.id) : false}
            isArchived={current ? archivedDispatches.some((a) => a.id === current.id) : false}
            onToggleFavorite={() => current && handleToggleFavorite(current.id)}
            onArchive={handleArchive}
            onUnarchive={handleUnarchive}
            onBack={() => goTo('flux-direct')}
            onGoToFavorites={() => goTo('favoris')}
          />
        )}

        {activeTab === 'favoris' && (
          <FavorisView
            allDispatches={knownDispatches}
            favoriteIds={favoriteIds}
            archivedDispatches={archivedDispatches}
            cachedDispatches={cachedDispatches}
            onToggleFavorite={handleToggleFavorite}
            onSelectDispatch={handleSelect}
            onPurgeCache={async () => {
              await purgeCache();
              setCachedDispatches([]);
            }}
            onPurgeAll={async () => {
              await purgeAll();
              setFavoriteIds([]);
              setCachedDispatches([]);
              setArchivedDispatches([]);
            }}
          />
        )}

        {activeTab === 'sources' && (
          <SourcesView
            filters={filters}
            onChange={handleFiltersChange}
            statuses={feed.sources}
            customFeeds={customFeeds}
            onCustomFeedsChange={handleCustomFeedsChange}
          />
        )}

        {activeTab === 'a-propos' && <AProposView />}
      </main>

      <BottomNav activeTab={activeTab} onTabChange={goTo} favoritesCount={favoriteIds.length} />
    </div>
  );
}
