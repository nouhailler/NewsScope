import React, { useMemo, useState } from 'react';
import { DataSourceMode, Dispatch } from '../types';
import {
  buildFavoritesExportPayload,
  calculateStorageSize,
  exportFavoritesAsJson,
} from '../utils/storage';
import { FreshnessBanner } from './FreshnessBanner';

interface FavorisViewProps {
  allDispatches: Dispatch[];
  favoriteIds: string[];
  archivedDispatches?: Dispatch[];
  cachedDispatches?: Dispatch[];
  dataMode?: DataSourceMode;
  isOffline?: boolean;
  onToggleFavorite: (id: string) => void;
  onSelectDispatch: (id: string) => void;
  onOpenJsonInspector: () => void;
  onPurgeCacheOnly?: () => Promise<void>;
  onPurgeAll: () => void;
}

export const FavorisView: React.FC<FavorisViewProps> = ({
  allDispatches,
  favoriteIds,
  archivedDispatches = [],
  cachedDispatches = [],
  dataMode = 'live',
  isOffline = false,
  onToggleFavorite,
  onSelectDispatch,
  onOpenJsonInspector,
  onPurgeCacheOnly,
  onPurgeAll,
}) => {
  const [selectedAgency, setSelectedAgency] = useState<string>('all');
  const [provenanceFilter, setProvenanceFilter] = useState<'favorites' | 'archives' | 'cache'>('favorites');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportFilename, setExportFilename] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'cache' | 'all' | null>(null);

  const isDemoMode = dataMode === 'demo' && !isOffline;

  const baseDispatches = useMemo(() => {
    if (isDemoMode) {
      return allDispatches.filter((d) => favoriteIds.includes(d.id));
    }
    if (provenanceFilter === 'archives') {
      return archivedDispatches;
    }
    if (provenanceFilter === 'cache') {
      return cachedDispatches;
    }
    return allDispatches.filter((d) => favoriteIds.includes(d.id));
  }, [
    isDemoMode,
    provenanceFilter,
    allDispatches,
    favoriteIds,
    archivedDispatches,
    cachedDispatches,
  ]);

  const agencyCounts = useMemo(
    () => ({
      all: baseDispatches.length,
      reuters: baseDispatches.filter((d) => d.agency === 'reuters').length,
      bloomberg: baseDispatches.filter((d) => d.agency === 'bloomberg').length,
      afp: baseDispatches.filter((d) => d.agency === 'afp').length,
      other: baseDispatches.filter((d) => d.agency === 'other').length,
    }),
    [baseDispatches]
  );

  const filtered = useMemo(() => {
    return baseDispatches.filter((d) => {
      if (selectedAgency !== 'all' && d.agency !== selectedAgency) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = d.title.toLowerCase().includes(q);
        const matchExcerpt = d.excerpt.toLowerCase().includes(q);
        const matchDomain = (d.sourceDomain || '').toLowerCase().includes(q);
        const matchNote = d.analystNote?.toLowerCase().includes(q);
        if (!matchTitle && !matchExcerpt && !matchDomain && !matchNote) return false;
      }
      return true;
    });
  }, [baseDispatches, selectedAgency, searchQuery]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  const handleExport = () => {
    const filename = exportFavoritesAsJson(filtered);
    setExportFilename(filename);
    showToast(`Exportation JSON terminée (${filtered.length} dépêche(s))`);
  };

  const handleShareArchive = async () => {
    const payload = JSON.stringify(buildFavoritesExportPayload(filtered), null, 2);
    try {
      await navigator.clipboard?.writeText(payload);
      showToast(`Payload JSON (${filtered.length} dépêche(s)) copié dans le presse-papier`);
    } catch {
      showToast('Copie presse-papier indisponible dans ce contexte');
    }
  };

  const handleCopyLink = async (d: Dispatch) => {
    const targetUrl = d.cleanedUrl || d.canonicalUrl;
    try {
      await navigator.clipboard?.writeText(targetUrl);
      showToast('Lien assaini copié dans le presse-papier');
    } catch {
      showToast('Copie presse-papier indisponible');
    }
  };

  const realSavedCount = archivedDispatches.length + cachedDispatches.length;
  const fillPct =
    baseDispatches.length === 0 ? 0 : Math.min(100, Math.max(6, Math.round((baseDispatches.length / 250) * 100)));

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-4 space-y-4 pb-28 pt-2">
      {/* 1. Status Local & Telemetry IndexedDB */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h1 className="font-['Newsreader'] text-xl sm:text-2xl text-[#dae2fd] font-semibold tracking-tight">
            {isDemoMode ? 'Favoris de Démonstration (Isolés)' : 'Favoris, Archives & Cache Local'}
          </h1>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#222a3d] border border-emerald-400/30">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="font-['Geist'] text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
              IndexedDB Schéma v2
            </span>
          </div>
        </div>

        {/* Memory status card */}
        <div className="bg-[#131b2e] rounded-xl p-3.5 sm:p-4 shadow-md border border-[#222a3d] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-[#8ed5ff]">
                database
              </span>
              <span className="font-mono font-semibold text-[#8ed5ff]">
                IndexedDB : NewsScope_v1
              </span>
            </div>
            <span className="font-['Geist'] text-[#bdc8d1] text-[11px]">
              {isDemoMode
                ? 'Registre démo isolé'
                : `${archivedDispatches.length} archive(s) · ${cachedDispatches.length} cache 24h`}
            </span>
          </div>

          <div className="flex items-baseline justify-between pt-0.5">
            <span className="font-['Newsreader'] text-base sm:text-lg text-[#dae2fd] font-semibold">
              {baseDispatches.length} dépêche(s) dans cette vue
            </span>
            <span className="font-mono text-xs text-[#ffb690] font-medium">
              {calculateStorageSize(baseDispatches)}
            </span>
          </div>

          <div className="w-full bg-[#2d3449] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-[#38bdf8] h-full rounded-full transition-all duration-300"
              style={{ width: `${fillPct}%` }}
            />
          </div>

          {!isDemoMode && (
            <div className="flex items-center gap-1.5 pt-1 flex-wrap">
              {(
                [
                  { id: 'favorites', label: `Favoris (${favoriteIds.length})` },
                  { id: 'archives', label: `Archives (${archivedDispatches.length})` },
                  { id: 'cache', label: `Cache 24h (${cachedDispatches.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setProvenanceFilter(tab.id)}
                  className={`px-2.5 py-1 rounded font-mono text-[11px] font-semibold transition-colors ${
                    provenanceFilter === tab.id
                      ? 'bg-[#38bdf8] text-[#00354a]'
                      : 'bg-[#171f33] text-[#bdc8d1] hover:text-[#dae2fd]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {isDemoMode && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <span className="material-symbols-outlined text-amber-300 text-[18px] shrink-0">
            science
          </span>
          <span>
            Mode Démonstration actif : seuls les favoris synthétiques (<code>demo_favorites</code>) sont affichés ici. Ils ne contaminent ni le cache réel ni le mode hors-ligne.
          </span>
        </div>
      )}

      {/* 2. Toolbar, Search & Maintenance Actions */}
      <section className="flex flex-col gap-2.5">
        <div className="relative w-full">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#87929a] text-[18px]">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer par mot-clé, domaine ou titre..."
            className="w-full pl-9 pr-12 py-2.5 bg-[#171f33] rounded-lg font-['Geist'] text-xs sm:text-sm text-[#dae2fd] placeholder:text-[#87929a] focus:outline-none focus:bg-[#222a3d] transition-colors border border-[#222a3d]"
          />
        </div>

        {/* Agency Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <button
            onClick={() => setSelectedAgency('all')}
            className={`px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              selectedAgency === 'all'
                ? 'bg-[#8ed5ff] text-[#00354a]'
                : 'bg-[#171f33] text-[#dae2fd] hover:bg-[#222a3d]'
            }`}
          >
            <span>Toutes</span>
            <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
              {agencyCounts.all}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('reuters')}
            className={`px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              selectedAgency === 'reuters'
                ? 'bg-[#ffb690] text-[#552100]'
                : 'bg-[#171f33] text-[#dae2fd] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#ec6a06]" />
            <span>Reuters</span>
            <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
              {agencyCounts.reuters}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('bloomberg')}
            className={`px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              selectedAgency === 'bloomberg'
                ? 'bg-[#e1bfff] text-[#490080]'
                : 'bg-[#171f33] text-[#dae2fd] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#ce9bff]" />
            <span>Bloomberg</span>
            <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
              {agencyCounts.bloomberg}
            </span>
          </button>

          <button
            onClick={() => setSelectedAgency('afp')}
            className={`px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              selectedAgency === 'afp'
                ? 'bg-[#38bdf8] text-[#004965]'
                : 'bg-[#171f33] text-[#dae2fd] hover:bg-[#222a3d]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
            <span>AFP</span>
            <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
              {agencyCounts.afp}
            </span>
          </button>

          {agencyCounts.other > 0 && (
            <button
              onClick={() => setSelectedAgency('other')}
              className={`px-3 py-1.5 rounded-full font-['Geist'] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                selectedAgency === 'other'
                  ? 'bg-[#bdc8d1] text-[#0b1326]'
                  : 'bg-[#171f33] text-[#dae2fd] hover:bg-[#222a3d]'
              }`}
            >
              <span>Sources tierces</span>
              <span className="px-1.5 py-0.2 rounded-full font-mono text-[10px] bg-black/20">
                {agencyCounts.other}
              </span>
            </button>
          )}
        </div>

        {/* Maintenance Actions */}
        <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
          <button
            onClick={handleExport}
            disabled={filtered.length === 0}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-['Geist'] text-xs font-semibold transition-colors shadow-sm disabled:opacity-40 ${
              exportFilename
                ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-[#171f33] hover:bg-[#222a3d] text-[#8ed5ff]'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {exportFilename ? 'check_circle' : 'file_download'}
            </span>
            <span>
              {exportFilename
                ? `Exporté (${filtered.length} dépêche(s)) ✓`
                : 'Exporter JSON'}
            </span>
          </button>

          {!isDemoMode && (
            <div className="flex items-center gap-2">
              {onPurgeCacheOnly && (
                <button
                  onClick={() => setConfirmAction('cache')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171f33] hover:bg-[#222a3d] text-[#bdc8d1] font-['Geist'] text-xs font-semibold transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">cached</span>
                  <span>Vider cache 24h</span>
                </button>
              )}
              <button
                onClick={() => setConfirmAction('all')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171f33] hover:bg-rose-950/40 text-[#ffb4ab] font-['Geist'] text-xs font-semibold transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
                <span>Tout purger...</span>
              </button>
            </div>
          )}
        </div>

        {/* Inline accessible confirmation box (no window.confirm) */}
        {confirmAction && (
          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-400/40 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-rose-200 font-['Geist']">
              {confirmAction === 'cache'
                ? 'Supprimer uniquement le cache temporaire 24h (les archives et favoris restent intacts) ?'
                : 'Purger définitivement tous les favoris réels, archives et le cache local IndexedDB ?'}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1 rounded bg-[#222a3d] text-[#dae2fd] text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                onClick={async () => {
                  if (confirmAction === 'cache') {
                    await onPurgeCacheOnly?.();
                    showToast('Cache temporaire 24h vidé');
                  } else {
                    onPurgeAll();
                    showToast('Stockage local réel purgé');
                  }
                  setConfirmAction(null);
                }}
                className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Confirmer
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Exported JSON Rich Banner */}
      {exportFilename && (
        <div className="bg-[#171f33] rounded-xl p-3 border border-emerald-400/30 shadow-lg flex flex-col gap-2 relative overflow-hidden">
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-emerald-400" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-400/15 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-[20px]">download_done</span>
              </div>
              <div className="flex flex-col min-w-0">
                <h3 className="font-['Newsreader'] text-sm font-semibold text-[#dae2fd]">
                  Fichier JSON généré avec succès
                </h3>
                <p className="font-['Geist'] text-xs text-[#bdc8d1] mt-0.5">
                  {filtered.length} dépêche(s) exportée(s) • Provenance & SHA-256 inclus
                </p>
                <code className="font-mono text-[11px] text-[#8ed5ff] bg-[#222a3d] px-1.5 py-0.5 rounded truncate mt-1">
                  {exportFilename}
                </code>
              </div>
            </div>
            <button
              onClick={() => setExportFilename(null)}
              className="text-[#bdc8d1] hover:text-[#dae2fd] p-1 rounded hover:bg-[#222a3d]"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-[#222a3d]/60 pl-10">
            <button
              onClick={onOpenJsonInspector}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222a3d] hover:bg-[#2d3449] text-[#8ed5ff] font-['Geist'] text-xs font-semibold transition-colors"
            >
              <span className="material-symbols-outlined text-[14px]">visibility</span>
              <span>Inspecter JSON</span>
            </button>
            <button
              onClick={handleShareArchive}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222a3d] hover:bg-[#2d3449] text-[#bdc8d1] hover:text-[#dae2fd] font-['Geist'] text-xs transition-colors"
            >
              <span className="material-symbols-outlined text-[14px]">share</span>
              <span>Copier JSON</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. List of Saved Dispatches */}
      <section className="flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="bg-[#131b2e] rounded-xl p-8 flex flex-col items-center justify-center text-center border border-[#222a3d]">
            <span className="material-symbols-outlined text-[48px] text-[#87929a] mb-2">
              cloud_off
            </span>
            <p className="font-['Newsreader'] text-lg text-[#dae2fd] font-semibold mb-1">
              Aucune dépêche dans cette vue
            </p>
            <p className="font-['Source_Serif_4'] text-xs text-[#bdc8d1] max-w-xs mb-3">
              {isDemoMode
                ? 'Épinglez des dépêches depuis le mode Démonstration pour tester la vue favoris.'
                : 'Aucun article archivé ou en cache ne correspond à votre sélection actuelle.'}
            </p>
          </div>
        ) : (
          filtered.map((dispatch) => {
            const safeUrl = dispatch.cleanedUrl || dispatch.canonicalUrl;
            return (
              <article
                key={dispatch.id}
                className="bg-[#131b2e] rounded-xl p-3.5 sm:p-4 shadow-md relative overflow-hidden transition-all duration-200 border border-[#222a3d]"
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

                <div className="flex items-center justify-between gap-2 mb-2 pl-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded font-['Geist'] text-[10px] font-bold tracking-wider uppercase ${dispatch.agencyClass}`}
                    >
                      {dispatch.agencyLabel}
                    </span>
                    <span className="flex items-center gap-1 font-mono text-[10px] text-emerald-400 font-semibold uppercase">
                      <span className="material-symbols-outlined text-[13px]">offline_pin</span>
                      <span>{dispatch.provenance}</span>
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[#bdc8d1]">
                    {dispatch.isMock ? 'Jeu démo' : dispatch.timeAgo}
                  </span>
                </div>

                <div className="pl-2 mb-1.5">
                  <FreshnessBanner
                    timestamp={dispatch.timestamp}
                    isMock={dispatch.isMock}
                    size="normal"
                  />
                </div>

                <h2
                  onClick={() => onSelectDispatch(dispatch.id)}
                  className="font-['Newsreader'] text-base sm:text-lg text-[#dae2fd] font-semibold leading-snug mb-1.5 pl-2 hover:text-[#8ed5ff] cursor-pointer transition-colors"
                >
                  {dispatch.title}
                </h2>

                <p className="font-['Source_Serif_4'] text-xs text-[#bdc8d1] mb-2 pl-2 line-clamp-2">
                  {dispatch.excerpt}
                </p>

                <div className="flex items-center justify-between pt-1 pl-2 border-t border-[#222a3d]/50">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        onToggleFavorite(dispatch.id);
                        showToast('Favori retiré');
                      }}
                      className="p-2 rounded-lg bg-[#171f33] hover:bg-[#222a3d] text-[#ffb690] transition-colors"
                      title="Retirer des favoris"
                    >
                      <span
                        className="material-symbols-outlined text-[18px]"
                        style={{ fontVariationSettings: "'FILL' 1" }}
                      >
                        bookmark_remove
                      </span>
                    </button>

                    <button
                      onClick={() => handleCopyLink(dispatch)}
                      className="p-2 rounded-lg bg-[#171f33] hover:bg-[#222a3d] text-[#bdc8d1] hover:text-[#dae2fd] transition-colors"
                      title="Copier le lien assaini"
                    >
                      <span className="material-symbols-outlined text-[18px]">share</span>
                    </button>
                  </div>

                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171f33] hover:bg-[#222a3d] text-[#bdc8d1] hover:text-[#dae2fd] font-['Geist'] text-xs transition-colors"
                  >
                    <span>Ouvrir l'original</span>
                    <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                  </a>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* 5. Storage Schema & Privacy Footer */}
      <section className="mt-4">
        <div className="bg-[#131b2e] rounded-xl p-3.5 sm:p-4 shadow-sm border border-[#222a3d] flex items-center justify-between flex-wrap gap-2">
          <span className="font-mono text-[11px] text-[#bdc8d1]">
            Schéma DB : NewsScope_v1 (v2) · {realSavedCount} dépêche(s) réelle(s) persistée(s)
          </span>
          <span className="font-mono text-[11px] text-emerald-400">
            0 cookie · 0 sync serveur
          </span>
        </div>
      </section>

      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-[#2d3449] text-[#dae2fd] px-4 py-2 rounded-lg font-['Geist'] text-xs shadow-xl flex items-center gap-2 z-50 border border-[#38bdf8]/40">
          <span className="material-symbols-outlined text-[16px] text-emerald-400">
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
