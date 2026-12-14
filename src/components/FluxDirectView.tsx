import React, { useMemo, useState } from 'react';
import { Dispatch, DataSourceMode, LiveFetchState, SourceScope } from '../types';
import { FreshnessBanner } from './FreshnessBanner';

interface FluxDirectViewProps {
  dispatches: Dispatch[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSelectDispatch: (id: string) => void;
  onOpenDiagnostic: () => void;
  isOffline: boolean;
  onRefresh: () => void;
  isRefreshing: boolean;
  dataMode: DataSourceMode;
  onToggleDataMode: () => void;
  liveState: LiveFetchState;
  lastSyncTime?: string | null;
  cachedCount?: number;
  archivedCount?: number;
  rawLiveCount?: number;
  excludeThirdParty?: boolean;
  sourceScope?: SourceScope;
  onWidenSources?: () => void;
  autoRefresh?: boolean;
  onToggleAutoRefresh?: () => void;
  onDisableStrictFilter?: () => void;
}

const SCOPE_LABEL: Record<SourceScope, string> = {
  agencies: 'Agences seules',
  press: 'Agences + presse internationale',
  all: 'Toutes sources GDELT',
};

const PROVENANCE_BADGE: Record<
  Dispatch['provenance'],
  { label: string; icon: string; cls: string }
> = {
  live: {
    label: 'GDELT DIRECT',
    icon: 'rss_feed',
    cls: 'bg-[#004965]/40 text-[#8ed5ff] border border-[#38bdf8]/30',
  },
  archive: {
    label: 'ARCHIVE',
    icon: 'inventory_2',
    cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30',
  },
  cache: {
    label: 'CACHE 24H',
    icon: 'cached',
    cls: 'bg-[#222a3d] text-[#bdc8d1] border border-[#3e484f]/40',
  },
  demo: {
    label: 'DÉMO',
    icon: 'science',
    cls: 'bg-amber-400/15 text-amber-300 border border-amber-400/25',
  },
};

export const FluxDirectView: React.FC<FluxDirectViewProps> = ({
  dispatches,
  favorites,
  onToggleFavorite,
  onSelectDispatch,
  onOpenDiagnostic,
  isOffline,
  onRefresh,
  isRefreshing,
  dataMode,
  onToggleDataMode,
  liveState,
  lastSyncTime,
  cachedCount = 0,
  archivedCount = 0,
  rawLiveCount = 0,
  excludeThirdParty = true,
  sourceScope = 'press',
  onWidenSources,
  autoRefresh = false,
  onToggleAutoRefresh,
  onDisableStrictFilter,
}) => {
  const [selectedAgency, setSelectedAgency] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'recent' | 'relevance'>('recent');
  const [timeWindow, setTimeWindow] = useState<'all' | '24h' | '7j' | '30j'>('all');
  const [showBanner, setShowBanner] = useState(true);

  const agencyCounts = useMemo(
    () => ({
      all: dispatches.length,
      reuters: dispatches.filter((d) => d.agency === 'reuters').length,
      bloomberg: dispatches.filter((d) => d.agency === 'bloomberg').length,
      afp: dispatches.filter((d) => d.agency === 'afp').length,
      aie: dispatches.filter((d) => d.agency === 'aie').length,
      other: dispatches.filter((d) => d.agency === 'other').length,
    }),
    [dispatches]
  );

  const filteredDispatches = useMemo(() => {
    const nowMs = Date.now();
    const maxAgeMs =
      timeWindow === '24h'
        ? 24 * 60 * 60 * 1000
        : timeWindow === '7j'
        ? 7 * 24 * 60 * 60 * 1000
        : timeWindow === '30j'
        ? 30 * 24 * 60 * 60 * 1000
        : null;

    const queryLower = searchQuery.trim().toLowerCase();

    const filtered = dispatches.filter((d) => {
      if (selectedAgency !== 'all' && d.agency !== selectedAgency) {
        return false;
      }

      if (maxAgeMs !== null && !d.isMock) {
        const parsed = Date.parse(d.timestamp);
        if (!Number.isNaN(parsed) && nowMs - parsed > maxAgeMs) {
          return false;
        }
      }

      if (queryLower) {
        const matchTitle = d.title.toLowerCase().includes(queryLower);
        const matchExcerpt = d.excerpt.toLowerCase().includes(queryLower);
        const matchCategory = d.category.toLowerCase().includes(queryLower);
        const matchDomain = (d.sourceDomain || '').toLowerCase().includes(queryLower);
        const matchTags = d.thematicTags.some((t) => t.toLowerCase().includes(queryLower));
        if (!matchTitle && !matchExcerpt && !matchCategory && !matchDomain && !matchTags) {
          return false;
        }
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === 'relevance') {
        if (a.isCanonical !== b.isCanonical) return a.isCanonical ? -1 : 1;
        if (queryLower) {
          const aTitleHit = a.title.toLowerCase().includes(queryLower) ? 1 : 0;
          const bTitleHit = b.title.toLowerCase().includes(queryLower) ? 1 : 0;
          if (aTitleHit !== bTitleHit) return bTitleHit - aTitleHit;
        }
      }
      const ta = Date.parse(a.timestamp);
      const tb = Date.parse(b.timestamp);
      const validA = !Number.isNaN(ta);
      const validB = !Number.isNaN(tb);
      if (validA && validB) return tb - ta;
      if (validA) return -1;
      if (validB) return 1;
      return 0;
    });

    return sorted;
  }, [dispatches, selectedAgency, searchQuery, sortMode, timeWindow]);

  const formattedLastSync = lastSyncTime
    ? new Date(lastSyncTime).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const hasLiveError =
    !isOffline &&
    dataMode === 'live' &&
    Boolean(liveState.lastError || liveState.rateLimited);

  const filteredOutByThirdParty =
    !isOffline &&
    dataMode === 'live' &&
    excludeThirdParty &&
    rawLiveCount > 0 &&
    dispatches.length === 0;

  return (
    <div className="flex flex-col w-full max-w-4xl mx-auto px-3 sm:px-4 space-y-4 pb-24 pt-2">
      {/* 1. Status & Provenance Banner */}
      {showBanner && (
        <section
          id="reconnect-banner"
          className="flex flex-col bg-[#131b2e] rounded-xl p-3.5 sm:p-4 shadow-md relative overflow-hidden border border-[#222a3d]"
        >
          <div
            className={`absolute top-0 left-0 right-0 h-0.5 ${
              isOffline
                ? 'bg-amber-400'
                : dataMode === 'demo'
                ? 'bg-amber-400'
                : hasLiveError
                ? 'bg-rose-400'
                : 'bg-[#38bdf8]'
            }`}
          />
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded bg-[#222a3d] flex items-center justify-center text-[#38bdf8] shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  {isOffline
                    ? 'cloud_off'
                    : dataMode === 'demo'
                    ? 'science'
                    : hasLiveError
                    ? 'error'
                    : 'wifi_tethering'}
                </span>
              </div>
              <div className="flex flex-col">
                <span
                  className={`font-['Geist'] text-[11px] uppercase tracking-wider font-bold ${
                    isOffline
                      ? 'text-amber-300'
                      : dataMode === 'demo'
                      ? 'text-amber-300'
                      : hasLiveError
                      ? 'text-rose-300'
                      : 'text-[#38bdf8]'
                  }`}
                >
                  {isOffline
                    ? 'Mode Hors-Ligne Souverain'
                    : dataMode === 'demo'
                    ? 'Jeu de Démonstration Fictif'
                    : liveState.rateLimited
                    ? 'GDELT 429 : Cooldown Actif'
                    : liveState.lastError
                    ? 'Erreur Connecteur GDELT'
                    : 'Connexion GDELT DOC 2.0'}
                </span>
                <span className="font-mono text-[10px] text-[#bdc8d1]">
                  {isOffline
                    ? `${archivedCount} archive(s) pérenne(s) · ${cachedCount} en cache 24h`
                    : dataMode === 'demo'
                    ? 'Données de test statiques isolées (non représentatives du direct)'
                    : liveState.lastFetchTime
                    ? `Dernière requête : ${liveState.lastFetchTime.toLocaleTimeString('fr-FR')}${
                        liveState.isProxy ? ' via proxy /api/gdelt' : ''
                      }`
                    : formattedLastSync
                    ? `Dernière synchro réussie : ${formattedLastSync}`
                    : 'Prêt pour interrogation live'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold ${
                  dataMode === 'demo'
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                    : isOffline
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-[#222a3d] text-[#38bdf8]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    dataMode === 'demo'
                      ? 'bg-amber-400'
                      : isOffline
                      ? 'bg-amber-400'
                      : 'bg-[#38bdf8] animate-pulse'
                  }`}
                />
                {isOffline
                  ? 'HORS-LIGNE'
                  : dataMode === 'demo'
                  ? 'DONNÉES FICTIVES'
                  : `${dispatches.length} ARTICLES`}
              </span>
              <button
                onClick={() => setShowBanner(false)}
                className="text-[#87929a] hover:text-[#dae2fd] p-1"
                title="Masquer le bandeau"
                aria-label="Masquer le bandeau"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          </div>

          <p className="font-['Source_Serif_4'] text-[13px] text-[#dae2fd] leading-relaxed mb-2.5">
            {isOffline ? (
              <>
                Mode hors-ligne actif. <strong>{dispatches.length} dépêche(s) réelle(s)</strong>{' '}
                (archives + cache 24h) stockées dans IndexedDB restent consultables sans aucune émission réseau.
                {formattedLastSync && ` Dernière synchro GDELT : ${formattedLastSync}.`}
              </>
            ) : dataMode === 'demo' ? (
              <>
                Ces dépêches sont <strong>explicitement fictives</strong> et isolées dans un registre séparé.
                Basculez sur le mode Direct pour interroger l'API GDELT DOC 2.0 via le proxy sécurisé.
              </>
            ) : liveState.rateLimited ? (
              <>
                GDELT applique une limitation de débit (1 requête toutes les 5 secondes par IP).
                {dispatches.length > 0 && ' Les dépêches déjà chargées restent affichées ci-dessous.'}
              </>
            ) : liveState.lastError ? (
              <>
                {liveState.lastError}
                {dispatches.length > 0 && ' Les dépêches précédentes restent consultables ci-dessous.'}
              </>
            ) : (
              <>
                Flux en direct alimenté par <strong>GDELT DOC 2.0</strong>. Vérification canonique du domaine,
                nettoyage des traceurs URL et déduplication stricte par URL.
              </>
            )}
          </p>

          <div className="flex items-center justify-between text-[#bdc8d1] font-mono text-[11px] mb-3">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[13px] text-[#38bdf8]">
                sync_alt
              </span>
              {isOffline
                ? `${dispatches.length} dépêche(s) réelle(s) disponibles hors-ligne`
                : dataMode === 'demo'
                ? `${dispatches.length} dépêches synthétiques de démonstration`
                : `${dispatches.length} dépêche(s) affichée(s)${
                    rawLiveCount > dispatches.length
                      ? ` (${rawLiveCount - dispatches.length} tierce(s) masquée(s))`
                      : ''
                  }`}
            </span>
            <span className="text-[#dae2fd]">
              {isOffline
                ? '0 ms (IndexedDB)'
                : dataMode === 'demo'
                ? '0 ms (Mémoire locale)'
                : liveState.lastResponseTimeMs !== null
                ? `${liveState.lastResponseTimeMs} ms (${liveState.lastResponseStatus ?? 'ERR'})`
                : 'En attente'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#222a3d]/60 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                onClick={onRefresh}
                disabled={isRefreshing || isOffline}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[#222a3d] hover:bg-[#31394d] text-[#dae2fd] font-['Geist'] text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <span
                  className={`material-symbols-outlined text-[14px] ${
                    isRefreshing ? 'animate-spin' : ''
                  }`}
                >
                  bolt
                </span>
                <span>
                  {isOffline
                    ? 'Réseau suspendu'
                    : isRefreshing
                    ? 'Requête en cours...'
                    : dataMode === 'live'
                    ? 'Actualiser via GDELT'
                    : 'Réafficher jeu démo'}
                </span>
              </button>

              <button
                onClick={onToggleDataMode}
                className="flex items-center gap-1 px-3 py-1.5 rounded bg-[#171f33] text-[#8ed5ff] hover:bg-[#222a3d] font-['Geist'] text-xs font-semibold transition-colors border border-[#222a3d]"
              >
                <span className="material-symbols-outlined text-[14px]">
                  {dataMode === 'live' ? 'science' : 'rss_feed'}
                </span>
                <span>
                  {dataMode === 'live' ? 'Passer en Mode Démo' : 'Passer en GDELT Direct'}
                </span>
              </button>
            </div>

            <button
              onClick={onOpenDiagnostic}
              className="flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-[#171f33] text-[#38bdf8] hover:bg-[#222a3d] font-['Geist'] text-xs font-semibold transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]">tune</span>
              <span>Diagnostic Réseau</span>
            </button>
          </div>

          {dataMode === 'live' && !isOffline && (
            <div className="flex items-center justify-between gap-2 pt-2 mt-2 border-t border-[#222a3d]/60 flex-wrap font-mono text-[10px] text-[#bdc8d1]">
              <span data-testid="source-scope-label">Périmètre : {SCOPE_LABEL[sourceScope]}</span>
              {onToggleAutoRefresh && (
                <button
                  role="switch"
                  aria-checked={autoRefresh}
                  onClick={onToggleAutoRefresh}
                  className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
                    autoRefresh
                      ? 'border-[#38bdf8]/50 text-[#8ed5ff] bg-[#004965]/30'
                      : 'border-[#222a3d] text-[#87929a] hover:text-[#dae2fd]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">autorenew</span>
                  Auto-actualisation 5 min : {autoRefresh ? 'ON' : 'OFF'}
                </button>
              )}
            </div>
          )}

          {dataMode === 'live' && !isOffline && (liveState.queryWarnings?.length ?? 0) > 0 && (
            <ul className="mt-2 space-y-0.5 text-[10px] text-amber-300/90 font-mono">
              {liveState.queryWarnings!.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Non-destructive error notice when preserved dispatches are still displayed */}
      {hasLiveError && dispatches.length > 0 && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-950/30 border border-rose-400/40 text-rose-200 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-rose-300 text-[18px] shrink-0">
              warning
            </span>
            <span className="truncate">{liveState.lastError}</span>
          </div>
          <button
            onClick={onOpenDiagnostic}
            className="px-2.5 py-1 rounded bg-rose-900/50 text-rose-100 font-mono text-[11px] shrink-0 hover:bg-rose-800/60"
          >
            Détails
          </button>
        </div>
      )}

      {/* 2. Search & Control Bar */}
      <section className="flex flex-col gap-2.5">
        <div className="relative flex items-center w-full bg-[#060e20] rounded-lg shadow-inner border border-[#222a3d]">
          <span className="material-symbols-outlined absolute left-3 text-[#bdc8d1] text-[18px]">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer localement les dépêches affichées (titre, domaine, tag)..."
            className="w-full h-11 pl-10 pr-20 bg-transparent text-[#dae2fd] placeholder:text-[#87929a] font-['Geist'] text-xs sm:text-sm focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 px-2 py-1 rounded bg-[#222a3d] text-[#bdc8d1] hover:text-[#dae2fd] font-mono text-[11px]"
            >
              CLR ⌫
            </button>
          )}
        </div>

        {/* Agency Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <button
            onClick={() => setSelectedAgency('all')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all shadow-sm ${
              selectedAgency === 'all'
                ? 'bg-[#8ed5ff] text-[#00354a]'
                : 'bg-[#171f33] text-[#bdc8d1] hover:bg-[#222a3d]'
            }`}
          >
            <span>Toutes</span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                selectedAgency === 'all'
                  ? 'bg-[#00354a]/20 text-[#00354a]'
                  : 'bg-[#2d3449] text-[#bdc8d1]'
              }`}
            >
              {agencyCounts.all}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('reuters')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all ${
              selectedAgency === 'reuters'
                ? 'bg-[#ffb690] text-[#552100]'
                : 'bg-[#171f33] text-[#ffb690] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#ec6a06]" />
            <span>Reuters</span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                selectedAgency === 'reuters'
                  ? 'bg-[#552100]/20 text-[#552100]'
                  : 'bg-[#2d3449] text-[#ffb690]'
              }`}
            >
              {agencyCounts.reuters}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('bloomberg')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all ${
              selectedAgency === 'bloomberg'
                ? 'bg-[#e1bfff] text-[#490080]'
                : 'bg-[#171f33] text-[#e1bfff] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#ce9bff]" />
            <span>Bloomberg</span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                selectedAgency === 'bloomberg'
                  ? 'bg-[#490080]/20 text-[#490080]'
                  : 'bg-[#2d3449] text-[#e1bfff]'
              }`}
            >
              {agencyCounts.bloomberg}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('afp')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all ${
              selectedAgency === 'afp'
                ? 'bg-[#38bdf8] text-[#004965]'
                : 'bg-[#171f33] text-[#8ed5ff] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#8ed5ff]" />
            <span>AFP</span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                selectedAgency === 'afp'
                  ? 'bg-[#004965]/20 text-[#004965]'
                  : 'bg-[#2d3449] text-[#8ed5ff]'
              }`}
            >
              {agencyCounts.afp}
            </span>
          </button>

          {agencyCounts.aie > 0 && (
            <button
              onClick={() => setSelectedAgency('aie')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all ${
                selectedAgency === 'aie'
                  ? 'bg-emerald-300 text-emerald-950'
                  : 'bg-[#171f33] text-emerald-300 hover:bg-[#222a3d]'
              }`}
            >
              <span>AIE</span>
              <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
                {agencyCounts.aie}
              </span>
            </button>
          )}

          {agencyCounts.other > 0 && (
            <button
              onClick={() => setSelectedAgency('other')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold whitespace-nowrap transition-all ${
                selectedAgency === 'other'
                  ? 'bg-[#bdc8d1] text-[#0b1326]'
                  : 'bg-[#171f33] text-[#bdc8d1] hover:bg-[#222a3d]'
              }`}
            >
              <span>Sources tierces</span>
              <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
                {agencyCounts.other}
              </span>
            </button>
          )}
        </div>

        {/* Sort & Local Time Filter Bar */}
        <div className="flex items-center justify-between gap-2 text-[#bdc8d1] pt-1">
          <div className="flex items-center gap-1 bg-[#131b2e] p-0.5 rounded-lg border border-[#222a3d]">
            <button
              onClick={() => setSortMode('recent')}
              className={`px-2.5 py-1 rounded text-xs font-semibold font-['Geist'] transition-colors ${
                sortMode === 'recent'
                  ? 'bg-[#222a3d] text-[#8ed5ff]'
                  : 'text-[#bdc8d1] hover:text-[#dae2fd]'
              }`}
            >
              Plus récentes
            </button>
            <button
              onClick={() => setSortMode('relevance')}
              className={`px-2.5 py-1 rounded text-xs font-semibold font-['Geist'] transition-colors ${
                sortMode === 'relevance'
                  ? 'bg-[#222a3d] text-[#8ed5ff]'
                  : 'text-[#bdc8d1] hover:text-[#dae2fd]'
              }`}
            >
              Pertinence
            </button>
          </div>

          <div className="flex items-center gap-1 bg-[#131b2e] p-0.5 rounded-lg font-mono text-[11px] border border-[#222a3d]">
            {(
              [
                { id: 'all', label: 'Tout' },
                { id: '24h', label: '24h' },
                { id: '7j', label: '7j' },
                { id: '30j', label: '30j' },
              ] as const
            ).map((w) => (
              <button
                key={w.id}
                onClick={() => setTimeWindow(w.id)}
                className={`px-2 py-1 rounded font-semibold transition-colors ${
                  timeWindow === w.id
                    ? 'bg-[#222a3d] text-[#dae2fd]'
                    : 'text-[#bdc8d1] hover:text-[#dae2fd]'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Section Header */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-2">
          <span className="font-['Geist'] text-xs font-bold tracking-wider text-[#dae2fd] uppercase">
            {isOffline
              ? 'Archives & Cache Hors-Ligne'
              : dataMode === 'live'
              ? 'Flux GDELT Direct'
              : 'Flux Démonstration'}{' '}
            ({filteredDispatches.length})
          </span>
          <span
            className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
              isOffline
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                : dataMode === 'live'
                ? 'bg-[#004965]/40 text-[#8ed5ff] border border-[#38bdf8]/40'
                : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
            }`}
          >
            {isOffline ? 'HORS-LIGNE' : dataMode === 'live' ? 'LIVE GDELT' : 'DÉMO SYNTHÉTIQUE'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#bdc8d1]">
          {liveState.lastFetchTime
            ? `Requête : ${liveState.lastFetchTime.toLocaleTimeString('fr-FR')}`
            : formattedLastSync
            ? `Synchro : ${formattedLastSync}`
            : 'Prêt'}
        </span>
      </div>

      {/* Permanent Banner in Demo Mode */}
      {dataMode === 'demo' && !isOffline && (
        <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 shadow-sm">
          <span className="material-symbols-outlined text-amber-400 text-[22px] shrink-0">
            science
          </span>
          <div className="flex flex-col text-xs leading-relaxed">
            <strong className="text-amber-300 font-['Geist'] uppercase tracking-wider text-[11px]">
              Mode Démonstration Actif • Données Synthétiques Fictives Isolées
            </strong>
            <span className="text-[#dae2fd]/85">
              Ces dépêches et leurs favoris sont strictement isolés du flux réel et ne sont jamais inscrits dans les archives ou le cache réel.
            </span>
          </div>
        </div>
      )}

      {/* 4. Dispatch Cards or Explicit State */}
      {liveState.isLoading && dispatches.length === 0 ? (
        <div className="bg-[#131b2e] rounded-xl p-10 flex flex-col items-center justify-center text-center border border-[#222a3d] space-y-3">
          <span className="material-symbols-outlined text-[42px] text-[#38bdf8] animate-spin">
            progress_activity
          </span>
          <p className="font-['Newsreader'] text-lg text-[#dae2fd] font-semibold">
            Interrogation de GDELT DOC 2.0 en cours...
          </p>
          <p className="font-['Source_Serif_4'] text-xs text-[#bdc8d1] max-w-sm">
            Requête réseau via /api/gdelt en cours. Vérification des domaines et déduplication stricte.
          </p>
        </div>
      ) : filteredDispatches.length === 0 ? (
        <div className="bg-[#131b2e] rounded-xl p-8 flex flex-col items-center justify-center text-center border border-[#222a3d]">
          <span className="material-symbols-outlined text-[48px] text-[#87929a] mb-2">
            {isOffline
              ? 'cloud_off'
              : liveState.rateLimited
              ? 'timer'
              : liveState.lastError
              ? 'error'
              : 'inbox'}
          </span>
          <p className="font-['Newsreader'] text-lg text-[#dae2fd] font-semibold mb-1">
            {isOffline
              ? 'Aucune dépêche réelle en cache ou archive'
              : liveState.rateLimited
              ? 'Limitation de débit GDELT active (HTTP 429)'
              : liveState.lastError
              ? 'Erreur lors de la requête GDELT'
              : filteredOutByThirdParty
              ? 'Dépêches masquées par le filtre strict d’agences'
              : 'Aucune dépêche trouvée'}
          </p>
          <p className="font-['Source_Serif_4'] text-xs text-[#bdc8d1] max-w-sm mb-4 leading-relaxed">
            {isOffline
              ? 'Aucun article réel n’est archivé ou mis en cache (TTL 24h) dans IndexedDB. Passez en ligne et actualisez pour enregistrer des dépêches.'
              : liveState.rateLimited
              ? liveState.lastError ||
                'GDELT impose un délai minimal de 5 secondes entre deux requêtes. Patientez avant de relancer.'
              : liveState.lastError
              ? liveState.lastError
              : filteredOutByThirdParty
              ? `${rawLiveCount} article(s) reçu(s) de GDELT proviennent de domaines tiers et sont exclus par l’option "Exclure les rediffusions tierces".`
              : dataMode === 'live'
              ? sourceScope === 'all'
                ? 'Aucun résultat renvoyé par GDELT DOC 2.0 : essayez des mots-clés plus généraux ou une fenêtre temporelle plus large.'
                : `Aucun résultat renvoyé par GDELT DOC 2.0 pour le périmètre « ${SCOPE_LABEL[sourceScope]} ». Les sites d’agences (Reuters, Bloomberg, AFP) sont peu indexés par GDELT : élargissez les sources.`
              : 'Aucune dépêche de démonstration ne correspond à votre filtre local.'}
          </p>
          <div className="flex items-center gap-2 flex-wrap justify-center">
            {!isOffline && dataMode === 'live' && filteredOutByThirdParty && onDisableStrictFilter && (
              <button
                onClick={onDisableStrictFilter}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-400 text-emerald-950 font-['Geist'] text-xs font-semibold hover:bg-emerald-300 transition-colors"
              >
                Afficher toutes les sources reçues
              </button>
            )}
            {!isOffline &&
              dataMode === 'live' &&
              !filteredOutByThirdParty &&
              !liveState.lastError &&
              !liveState.rateLimited &&
              onWidenSources && (
                <button
                  onClick={onWidenSources}
                  disabled={isRefreshing}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-400 text-emerald-950 font-['Geist'] text-xs font-semibold hover:bg-emerald-300 transition-colors disabled:opacity-50"
                >
                  {sourceScope === 'agencies'
                    ? 'Élargir à la presse internationale'
                    : 'Élargir à toutes les sources'}
                </button>
              )}
            {!isOffline && (
              <button
                onClick={onRefresh}
                disabled={isRefreshing || !!liveState.rateLimited}
                className="px-3.5 py-1.5 rounded-lg bg-[#38bdf8] text-[#00354a] font-['Geist'] text-xs font-semibold hover:bg-[#8ed5ff] transition-colors disabled:opacity-50"
              >
                {liveState.rateLimited ? 'Cooldown en cours...' : 'Relancer la requête'}
              </button>
            )}
            {dataMode === 'live' && (
              <button
                onClick={onToggleDataMode}
                className="px-3.5 py-1.5 rounded-lg bg-[#222a3d] text-[#dae2fd] font-['Geist'] text-xs font-semibold hover:bg-[#31394d] transition-colors"
              >
                Basculer en Mode Démo
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredDispatches.map((dispatch) => {
            const isSaved = favorites.includes(dispatch.id);
            const badge = PROVENANCE_BADGE[dispatch.provenance] || PROVENANCE_BADGE.live;
            const footerDomain =
              dispatch.sourceDomain ||
              dispatch.thirdPartySource ||
              (dispatch.agency === 'reuters'
                ? 'reuters.com'
                : dispatch.agency === 'bloomberg'
                ? 'bloomberg.com'
                : dispatch.agency === 'afp'
                ? 'afp.com'
                : 'domaine-inconnu');

            return (
              <article
                key={dispatch.id}
                className={`flex flex-col bg-[#131b2e] rounded-xl p-3.5 sm:p-4 relative overflow-hidden transition-all duration-200 group hover:bg-[#171f33] border border-[#222a3d] shadow-md ${
                  dispatch.isThirdPartyMention ? 'border-amber-400/30' : ''
                }`}
              >
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1 ${
                    dispatch.agency === 'reuters'
                      ? 'bg-[#ec6a06]'
                      : dispatch.agency === 'bloomberg'
                      ? 'bg-[#ce9bff]'
                      : dispatch.agency === 'afp'
                      ? 'bg-[#38bdf8]'
                      : 'bg-[#87929a]'
                  }`}
                />

                {/* Card Top Metadata Line */}
                <div className="flex items-center justify-between mb-2 pl-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded font-['Geist'] text-[10px] font-bold tracking-wider uppercase ${dispatch.agencyClass}`}
                    >
                      {dispatch.agencyLabel}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${badge.cls}`}
                    >
                      <span className="material-symbols-outlined text-[12px]">
                        {badge.icon}
                      </span>
                      <span>{badge.label}</span>
                    </span>

                    {dispatch.isThirdPartyMention && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 font-mono text-[10px] font-bold uppercase">
                        <span className="material-symbols-outlined text-[13px]">warning</span>
                        <span>Rediffusion tierce</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[#bdc8d1]">
                      {dispatch.isMock ? 'Jeu démo' : dispatch.timeAgo}
                    </span>
                    <button
                      onClick={() => onToggleFavorite(dispatch.id)}
                      aria-label={isSaved ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                        isSaved
                          ? 'text-[#ffb690] bg-[#ec6a06]/20'
                          : 'text-[#bdc8d1] hover:text-[#ffb690] hover:bg-[#222a3d]'
                      }`}
                      title={
                        dispatch.isMock
                          ? 'Épingler en favori de démonstration (isolé)'
                          : isSaved
                          ? 'Retirer des favoris'
                          : 'Épingler dans les favoris (archivé hors-ligne)'
                      }
                    >
                      <span
                        className="material-symbols-outlined text-[19px]"
                        style={{ fontVariationSettings: isSaved ? "'FILL' 1" : "'FILL' 0" }}
                      >
                        bookmark
                      </span>
                    </button>
                  </div>
                </div>

                {/* Day, Hour & Freshness Status Indicator */}
                <div className="pl-2 mb-1.5">
                  <FreshnessBanner
                    timestamp={dispatch.timestamp}
                    isMock={dispatch.isMock}
                    size="normal"
                  />
                </div>

                {/* Headline */}
                <h2
                  onClick={() => onSelectDispatch(dispatch.id)}
                  className="font-['Newsreader'] text-[17px] sm:text-[19px] text-[#dae2fd] font-semibold leading-snug tracking-tight mb-1.5 pl-2 group-hover:text-[#8ed5ff] cursor-pointer transition-colors"
                >
                  {dispatch.title}
                </h2>

                {dispatch.isThirdPartyMention && dispatch.thirdPartyWarning && (
                  <div className="flex items-start gap-2 p-2.5 my-1 ml-2 rounded bg-amber-400/10 text-amber-200 border border-amber-400/20">
                    <span className="material-symbols-outlined text-[17px] text-amber-300 mt-0.5 shrink-0">
                      info
                    </span>
                    <span className="font-['Source_Serif_4'] text-xs leading-snug">
                      {dispatch.thirdPartyWarning}
                    </span>
                  </div>
                )}

                <p className="font-['Source_Serif_4'] text-xs sm:text-[13px] text-[#bdc8d1] leading-relaxed line-clamp-2 pl-2 mb-2.5">
                  {dispatch.excerpt}
                </p>

                {dispatch.mediaImage && (
                  <div
                    onClick={() => onSelectDispatch(dispatch.id)}
                    className="relative w-full h-36 rounded-lg overflow-hidden my-2 cursor-pointer bg-[#060e20] border border-[#222a3d]"
                  >
                    <img
                      src={dispatch.mediaImage}
                      alt={dispatch.mediaCaption || dispatch.title}
                      className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b1326] via-[#0b1326]/30 to-transparent" />
                  </div>
                )}

                {dispatch.marketMetric && (
                  <div className="flex items-center gap-3 py-1 px-2.5 ml-2 mb-2 rounded bg-[#060e20] text-xs font-mono border border-[#222a3d] text-[#bdc8d1]">
                    <span>
                      {dispatch.marketMetric.label} :{' '}
                      <strong className="text-[#dae2fd]">{dispatch.marketMetric.value}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        dispatch.marketMetric.isPositive ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {dispatch.marketMetric.change}
                    </span>
                  </div>
                )}

                {/* Footer Strip */}
                <div className="flex items-center justify-between pl-2 pt-2 border-t border-[#222a3d]/60 text-[#bdc8d1] font-mono text-[11px]">
                  <div className="flex items-center gap-2 truncate">
                    <span className="text-[#dae2fd] font-medium truncate">{footerDomain}</span>
                    <span className="opacity-40">·</span>
                    <span className="text-[#87929a] truncate">
                      ID: #{dispatch.gkgId.slice(0, 14)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onSelectDispatch(dispatch.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222a3d] hover:bg-[#38bdf8] text-[#dae2fd] hover:text-[#004965] font-['Geist'] text-xs font-semibold transition-colors"
                    >
                      <span>Consulter</span>
                      <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 5. Local Storage Summary Footer */}
      <footer className="mt-4 pt-2">
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#131b2e] text-[#dae2fd] shadow-sm border border-[#222a3d]">
          <div className="w-9 h-9 rounded-full bg-[#8ed5ff]/10 flex items-center justify-center shrink-0 text-[#8ed5ff]">
            <span className="material-symbols-outlined text-[20px]">offline_pin</span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-['Geist'] text-xs font-semibold text-[#8ed5ff]">
              Stockage Local Souverain (IndexedDB)
            </span>
            <span className="font-['Source_Serif_4'] text-xs text-[#bdc8d1] leading-snug">
              {favorites.length} favori(s) dans ce mode · {archivedCount} archive(s) pérenne(s) ·{' '}
              {cachedCount} en cache 24h. Zéro cookie ni traçage externe.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
