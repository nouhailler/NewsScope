import React, { useMemo, useState } from 'react';
import { DataSourceMode, Dispatch } from '../types';
import {
  buildFavoritesExportPayload,
  calculateStorageSize,
  exportFavoritesAsJson,
} from '../utils/storage';
import { DispatchCard } from './DispatchCard';
import { chipLabelFor, getSourceInfo } from '../utils/sourceStyle';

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

  const sourceChips = useMemo(() => {
    const map = new Map<string, { key: string; label: string; dotClass: string; count: number }>();
    for (const d of baseDispatches) {
      const info = getSourceInfo(d);
      const entry = map.get(info.key);
      if (entry) entry.count += 1;
      else map.set(info.key, { key: info.key, label: chipLabelFor(info), dotClass: info.dotClass, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
  }, [baseDispatches]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseDispatches.filter((d) => {
      if (selectedAgency !== 'all' && getSourceInfo(d).key !== selectedAgency) return false;
      if (q) {
        const haystack = [d.title, d.excerpt, d.sourceDomain || '', d.analystNote || ''].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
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

  const realSavedCount = archivedDispatches.length + cachedDispatches.length;
  const secondaryButton =
    'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high font-sans text-xs font-medium text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40';

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto px-3 sm:px-6 gap-4 pb-28 pt-1">
      {/* En-tête de section */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-on-surface">
            {isDemoMode ? 'Favoris de démonstration' : 'Favoris'}
          </h1>
          <p className="font-sans text-sm text-on-surface-variant">
            {isDemoMode
              ? 'Registre démo isolé, jamais mélangé à vos données réelles'
              : `${favoriteIds.length} favori(s) · ${archivedDispatches.length} archive(s) · ${cachedDispatches.length} en cache 24 h · ${calculateStorageSize(baseDispatches)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleExport} disabled={filtered.length === 0} className={secondaryButton}>
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              {exportFilename ? 'check_circle' : 'file_download'}
            </span>
            {exportFilename ? `Exporté (${filtered.length}) ✓` : 'Exporter JSON'}
          </button>
          {!isDemoMode && onPurgeCacheOnly && (
            <button type="button" onClick={() => setConfirmAction('cache')} className={secondaryButton}>
              <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                cached
              </span>
              Vider cache 24h
            </button>
          )}
          {!isDemoMode && (
            <button
              type="button"
              onClick={() => setConfirmAction('all')}
              className={`${secondaryButton} !text-danger hover:!bg-danger/10`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                delete_sweep
              </span>
              Tout purger…
            </button>
          )}
        </div>
      </header>

      {isDemoMode && (
        <div className="flex items-start gap-3 px-3 py-2.5 rounded-xl bg-warning/10 border border-warning/30 font-sans text-xs text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-warning text-[20px] shrink-0">
            science
          </span>
          <span>
            Mode Démonstration actif : seuls les favoris synthétiques (<code>demo_favorites</code>) sont affichés ici.
            Ils ne contaminent ni le cache réel ni le mode hors-ligne.
          </span>
        </div>
      )}

      {confirmAction && (
        <div
          role="alertdialog"
          aria-label="Confirmation de suppression"
          className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-danger/10 border border-danger/40 font-sans text-sm"
        >
          <span className="text-danger">
            {confirmAction === 'cache'
              ? 'Supprimer uniquement le cache temporaire 24h (les archives et favoris restent intacts) ?'
              : 'Purger définitivement tous les favoris réels, archives et le cache local IndexedDB ?'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="h-9 px-3 rounded-lg bg-surface-container-high text-on-surface text-xs font-semibold"
            >
              Annuler
            </button>
            <button
              type="button"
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
              className="h-9 px-3 rounded-lg bg-danger hover:opacity-90 text-on-danger text-xs font-bold"
            >
              Confirmer
            </button>
          </div>
        </div>
      )}

      {exportFilename && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-success/10 border border-success/30 font-sans text-xs">
          <span className="flex items-center gap-2 min-w-0 text-on-surface">
            <span aria-hidden="true" className="material-symbols-outlined text-success text-[20px]">
              download_done
            </span>
            <span className="truncate">
              {filtered.length} dépêche(s) exportée(s) · <code className="font-mono">{exportFilename}</code>
            </span>
          </span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={onOpenJsonInspector} className="h-8 px-2.5 rounded-lg text-primary font-semibold hover:bg-surface-container-high">
              Inspecter JSON
            </button>
            <button type="button" onClick={handleShareArchive} className="h-8 px-2.5 rounded-lg text-primary font-semibold hover:bg-surface-container-high">
              Copier JSON
            </button>
            <button
              type="button"
              onClick={() => setExportFilename(null)}
              aria-label="Fermer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                close
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Onglets de provenance + recherche */}
      <section aria-label="Affiner les favoris" className="flex flex-col gap-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          {!isDemoMode && (
            <div role="group" aria-label="Type de stockage" className="inline-flex self-start p-0.5 rounded-lg bg-surface-container border border-surface-container-high">
              {(
                [
                  { id: 'favorites', label: 'Favoris', count: favoriteIds.length },
                  { id: 'archives', label: 'Archives', count: archivedDispatches.length },
                  { id: 'cache', label: 'Cache 24 h', count: cachedDispatches.length },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={provenanceFilter === tab.id}
                  onClick={() => setProvenanceFilter(tab.id)}
                  className={`h-8 px-3 rounded-md font-sans text-xs font-medium whitespace-nowrap transition-colors ${
                    provenanceFilter === tab.id
                      ? 'bg-surface-container-highest light:bg-surface-container-low text-on-surface shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
                </button>
              ))}
            </div>
          )}
          <label className="relative flex-1 flex items-center">
            <span className="sr-only">Filtrer les favoris</span>
            <span aria-hidden="true" className="material-symbols-outlined absolute left-3 text-[19px] text-outline">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer par mot-clé, domaine ou titre..."
              className="w-full h-10 pl-10 pr-3 rounded-lg bg-surface-container-low border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors"
            />
          </label>
        </div>

        {sourceChips.length > 1 && (
          <div role="group" aria-label="Filtrer par source" className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[{ key: 'all', label: 'Toutes', dotClass: '', count: baseDispatches.length }, ...sourceChips].map((chip) => {
              const active = selectedAgency === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedAgency(chip.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full border font-sans text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-on-surface text-surface border-on-surface'
                      : 'bg-surface-container-low border-surface-container-high text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {chip.dotClass && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${chip.dotClass}`} />}
                  {chip.label}
                  <span className="tabular-nums opacity-70">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Liste */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-3 px-6 py-12 rounded-2xl bg-surface-container-low border border-surface-container-high">
          <span className="w-14 h-14 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[28px]">
              bookmark
            </span>
          </span>
          <h2 className="font-display text-xl font-semibold text-on-surface">Aucune dépêche dans cette vue</h2>
          <p className="font-serif text-sm text-on-surface-variant max-w-sm">
            {isDemoMode
              ? 'Épinglez des dépêches depuis le mode Démonstration pour tester la vue favoris.'
              : 'Touchez l’icône signet d’une dépêche pour la retrouver ici, même hors-ligne.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((dispatch) => (
            <DispatchCard
              key={dispatch.id}
              dispatch={dispatch}
              isSaved={favoriteIds.includes(dispatch.id)}
              onToggleFavorite={(id) => {
                const wasSaved = favoriteIds.includes(id);
                onToggleFavorite(id);
                showToast(wasSaved ? 'Favori retiré' : 'Ajouté aux favoris');
              }}
              onSelect={onSelectDispatch}
              showProvenance
            />
          ))}
        </div>
      )}

      <p className="pt-2 text-center font-sans text-xs text-outline">
        {realSavedCount} dépêche(s) réelle(s) conservée(s) sur cet appareil · aucun cookie, aucune synchronisation
        serveur.
      </p>

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-on-surface text-surface font-sans text-sm shadow-xl"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          {toastMessage}
        </div>
      )}
    </div>
  );
};
