import React, { useMemo, useState } from 'react';
import { Dispatch } from '../types';
import { DispatchCard } from './DispatchCard';
import { buildSourceChips } from '../utils/sourceStyle';
import { Segmented } from './ui';

interface FavorisViewProps {
  /** Tous les articles connus (direct, cache, archives) pour retrouver les favoris */
  allDispatches: Dispatch[];
  favoriteIds: string[];
  archivedDispatches: Dispatch[];
  cachedDispatches: Dispatch[];
  onToggleFavorite: (id: string) => void;
  onSelectDispatch: (id: string) => void;
  onPurgeCache: () => Promise<void>;
  onPurgeAll: () => Promise<void>;
}

type View = 'favorites' | 'archives' | 'cache';

export const FavorisView: React.FC<FavorisViewProps> = ({
  allDispatches,
  favoriteIds,
  archivedDispatches,
  cachedDispatches,
  onToggleFavorite,
  onSelectDispatch,
  onPurgeCache,
  onPurgeAll,
}) => {
  const [view, setView] = useState<View>('favorites');
  const [selectedSource, setSelectedSource] = useState('all');
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState<'cache' | 'all' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const base = useMemo(() => {
    if (view === 'archives') return archivedDispatches;
    if (view === 'cache') return cachedDispatches;
    const byId = new Map(allDispatches.map((d) => [d.id, d]));
    return favoriteIds.map((id) => byId.get(id)).filter((d): d is Dispatch => Boolean(d));
  }, [view, allDispatches, favoriteIds, archivedDispatches, cachedDispatches]);

  const chips = useMemo(() => buildSourceChips(base), [base]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return base.filter(
      (d) =>
        (selectedSource === 'all' || d.sourceId === selectedSource) &&
        (!q || `${d.title} ${d.summary} ${d.sourceName}`.toLowerCase().includes(q))
    );
  }, [base, selectedSource, query]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const secondaryButton =
    'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high font-sans text-xs font-medium text-on-surface hover:bg-surface-container-high transition-colors';

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto px-3 sm:px-6 gap-4 pb-28 pt-1">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-on-surface">Favoris</h1>
          <p className="font-sans text-sm text-on-surface-variant">
            {favoriteIds.length} favori(s) · {archivedDispatches.length} archive(s) · {cachedDispatches.length} en cache
            24 h
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setConfirm('cache')} className={secondaryButton}>
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              cached
            </span>
            Vider le cache
          </button>
          <button type="button" onClick={() => setConfirm('all')} className={`${secondaryButton} !text-danger hover:!bg-danger/10`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              delete_sweep
            </span>
            Tout effacer…
          </button>
        </div>
      </header>

      {confirm && (
        <div
          role="alertdialog"
          aria-label="Confirmation de suppression"
          className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-danger/10 border border-danger/40 font-sans text-sm"
        >
          <span className="text-danger">
            {confirm === 'cache'
              ? 'Vider le cache 24 h ? Les favoris et archives sont conservés.'
              : 'Effacer définitivement les favoris, archives et le cache de cet appareil ?'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="h-9 px-3 rounded-lg bg-surface-container-high text-on-surface text-xs font-semibold"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={async () => {
                if (confirm === 'cache') {
                  await onPurgeCache();
                  showToast('Cache vidé');
                } else {
                  await onPurgeAll();
                  showToast('Données locales effacées');
                }
                setConfirm(null);
              }}
              className="h-9 px-3 rounded-lg bg-danger hover:opacity-90 text-on-danger text-xs font-bold"
            >
              Confirmer
            </button>
          </div>
        </div>
      )}

      <section aria-label="Affiner les favoris" className="flex flex-col gap-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <Segmented
            label="Type de stockage"
            value={view}
            onChange={(v) => {
              setView(v);
              setSelectedSource('all');
            }}
            options={[
              { id: 'favorites', label: `Favoris ${favoriteIds.length}` },
              { id: 'archives', label: `Archives ${archivedDispatches.length}` },
              { id: 'cache', label: `Cache 24 h ${cachedDispatches.length}` },
            ]}
          />
          <label className="relative flex-1 flex items-center">
            <span className="sr-only">Filtrer</span>
            <span aria-hidden="true" className="material-symbols-outlined absolute left-3 text-[19px] text-outline">
              search
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer par mot-clé ou titre…"
              className="w-full h-10 pl-10 pr-3 rounded-lg bg-surface-container-low border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors"
            />
          </label>
        </div>

        {chips.length > 1 && (
          <div role="group" aria-label="Filtrer par source" className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[{ key: 'all', label: 'Toutes', dotClass: '', count: base.length }, ...chips].map((chip) => {
              const active = selectedSource === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedSource(chip.key)}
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

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-3 px-6 py-12 rounded-2xl bg-surface-container-low border border-surface-container-high">
          <span className="w-14 h-14 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[28px]">
              bookmark
            </span>
          </span>
          <h2 className="font-display text-xl font-semibold text-on-surface">Rien ici pour le moment</h2>
          <p className="font-serif text-sm text-on-surface-variant max-w-sm">
            Touchez l’icône signet d’un article pour le retrouver ici, même hors-ligne.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((d) => (
            <DispatchCard
              key={d.id}
              dispatch={d}
              isSaved={favoriteIds.includes(d.id)}
              onToggleFavorite={(id) => {
                const was = favoriteIds.includes(id);
                onToggleFavorite(id);
                showToast(was ? 'Favori retiré' : 'Ajouté aux favoris');
              }}
              onSelect={onSelectDispatch}
              showProvenance
            />
          ))}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-on-surface text-surface font-sans text-sm shadow-xl"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          {toast}
        </div>
      )}
    </div>
  );
};
