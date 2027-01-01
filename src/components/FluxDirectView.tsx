import React, { useEffect, useMemo, useState } from 'react';
import { Dispatch, FeedState } from '../types';
import { DispatchCard, DispatchCardSkeleton } from './DispatchCard';
import { buildSourceChips } from '../utils/sourceStyle';
import { getDayGroup, parseTimestamp } from '../utils/timeFormat';
import { FeedErrorInfo, FeedErrorOutlook } from './FeedErrorInfo';
import { Segmented } from './ui';

interface FluxDirectViewProps {
  dispatches: Dispatch[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSelectDispatch: (id: string) => void;
  isOffline: boolean;
  onRefresh: () => void;
  feed: FeedState;
  cachedCount?: number;
  archivedCount?: number;
  autoRefresh?: boolean;
  onToggleAutoRefresh?: () => void;
  onOpenSources?: () => void;
}

type TimeWindow = 'all' | '6h' | '24h';
const WINDOW_MS: Record<TimeWindow, number | null> = { all: null, '6h': 6 * 3600_000, '24h': 24 * 3600_000 };

/** Rafraîchit l'heure de référence chaque minute pour garder les « il y a … » exacts */
function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const primaryButton =
  'h-9 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50';

export const FluxDirectView: React.FC<FluxDirectViewProps> = ({
  dispatches,
  favorites,
  onToggleFavorite,
  onSelectDispatch,
  isOffline,
  onRefresh,
  feed,
  cachedCount = 0,
  archivedCount = 0,
  autoRefresh = false,
  onToggleAutoRefresh,
  onOpenSources,
}) => {
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');
  const now = useNow();

  const sourceChips = useMemo(() => buildSourceChips(dispatches), [dispatches]);

  // La source sélectionnée peut disparaître après une actualisation
  useEffect(() => {
    if (selectedSource !== 'all' && !sourceChips.some((c) => c.key === selectedSource)) setSelectedSource('all');
  }, [sourceChips, selectedSource]);

  const filtered = useMemo(() => {
    const maxAge = WINDOW_MS[timeWindow];
    const q = searchQuery.trim().toLowerCase();
    return dispatches
      .filter((d) => {
        if (selectedSource !== 'all' && d.sourceId !== selectedSource) return false;
        if (maxAge !== null) {
          const t = d.publishedAt ? Date.parse(d.publishedAt) : NaN;
          if (Number.isNaN(t) || now.getTime() - t > maxAge) return false;
        }
        if (q && !`${d.title} ${d.summary} ${d.sourceName}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  }, [dispatches, selectedSource, searchQuery, timeWindow, now]);

  const lead = filtered[0];
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: Dispatch[] }[] = [];
    for (const d of filtered.slice(1)) {
      const g = getDayGroup(parseTimestamp(d.publishedAt ?? undefined), now);
      const last = out[out.length - 1];
      if (last && last.key === g.key) last.items.push(d);
      else out.push({ key: g.key, label: g.label, items: [d] });
    }
    return out;
  }, [filtered, now]);

  const failedSources = feed.sources.filter((s) => !s.ok);
  const okCount = feed.sources.length - failedSources.length;
  const syncLabel = feed.lastSyncTime
    ? feed.lastSyncTime.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : null;
  const count = `${dispatches.length} article${dispatches.length > 1 ? 's' : ''}`;

  const tone = isOffline ? 'bg-warning' : feed.isLoading ? 'bg-primary-container' : feed.error ? 'bg-danger' : 'bg-success';
  const statusTitle = isOffline
    ? `Hors-ligne · ${count}`
    : feed.isLoading
    ? 'Actualisation…'
    : feed.error
    ? 'Actualités indisponibles'
    : `En direct · ${count}`;
  const statusDetail = isOffline
    ? `${archivedCount} archive(s) · ${cachedCount} en cache 24 h, sur cet appareil`
    : feed.isLoading
    ? 'Lecture des flux RSS'
    : feed.error
    ? feed.error.message
    : [
        syncLabel ? `Mis à jour à ${syncLabel}` : null,
        feed.sources.length ? `${okCount}/${feed.sources.length} sources` : null,
        autoRefresh ? 'auto 10 min' : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const showSkeleton = feed.isLoading && dispatches.length === 0 && !isOffline && !feed.error;

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto px-3 sm:px-6 gap-4 pb-24 pt-1">
      {/* 1. Barre d'état */}
      <section
        aria-label="État du flux"
        className="relative overflow-hidden rounded-xl bg-surface-container-low border border-surface-container-high light:shadow-sm"
      >
        {feed.isLoading && (
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-primary-container animate-pulse" />
        )}
        <div className="flex items-center gap-2 sm:gap-3 p-3 sm:px-4">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone}`} />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="font-sans text-sm font-semibold text-on-surface truncate">{statusTitle}</p>
            <p
              className={`font-sans text-xs truncate ${feed.error && !isOffline ? 'text-danger' : 'text-on-surface-variant'}`}
              title={statusDetail}
            >
              {statusDetail}
            </p>
          </div>
          {onToggleAutoRefresh && !isOffline && (
            <button
              type="button"
              role="switch"
              aria-checked={autoRefresh}
              onClick={onToggleAutoRefresh}
              title="Actualiser automatiquement toutes les 10 minutes"
              className={`hidden sm:inline-flex items-center gap-1 h-9 px-2.5 rounded-lg font-sans text-xs font-medium transition-colors ${
                autoRefresh ? 'text-primary bg-primary-container/15' : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                schedule
              </span>
              Auto
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={feed.isLoading || isOffline}
            aria-label="Actualiser le flux"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${feed.isLoading ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span className="hidden sm:inline">{feed.isLoading ? 'Actualisation…' : 'Actualiser'}</span>
          </button>
        </div>
      </section>

      {/* Sources en panne : signalées sans bloquer les autres */}
      {!isOffline && !feed.isLoading && !feed.error && failedSources.length > 0 && (
        <p className="-mt-2 px-1 flex gap-1.5 font-sans text-xs text-warning">
          <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
            warning
          </span>
          <span>
            Indisponible{failedSources.length > 1 ? 's' : ''} pour le moment :{' '}
            {failedSources.map((s) => s.name).join(', ')}
          </span>
        </p>
      )}

      {/* Erreur non destructive : les articles déjà chargés restent affichés */}
      {feed.error && !isOffline && dispatches.length > 0 && (
        <p className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-danger/10 border border-danger/30 text-danger font-sans text-xs">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
            error
          </span>
          <span>
            {feed.error.message} Les articles précédents restent affichés.{' '}
            <FeedErrorOutlook error={feed.error} nextRetryAt={feed.nextRetryAt} isLoading={feed.isLoading} />
          </span>
        </p>
      )}

      {/* 2. Recherche, période et sources */}
      <section aria-label="Affiner l’affichage" className="flex flex-col gap-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <label className="relative flex-1 flex items-center">
            <span className="sr-only">Rechercher dans les articles</span>
            <span aria-hidden="true" className="material-symbols-outlined absolute left-3 text-[19px] text-outline">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher dans les articles…"
              className="w-full h-10 pl-10 pr-3 rounded-lg bg-surface-container-low border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors"
            />
          </label>
          <Segmented
            label="Période affichée"
            value={timeWindow}
            onChange={setTimeWindow}
            options={[
              { id: 'all', label: 'Tout' },
              { id: '6h', label: '6 h' },
              { id: '24h', label: '24 h' },
            ]}
          />
        </div>

        {sourceChips.length > 1 && (
          <div role="group" aria-label="Filtrer par source" className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0 pb-0.5">
            {[{ key: 'all', label: 'Toutes', dotClass: '', count: dispatches.length }, ...sourceChips].map((chip) => {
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
                      : 'bg-surface-container-low border-surface-container-high text-on-surface-variant hover:text-on-surface hover:border-outline-variant'
                  }`}
                >
                  {chip.dotClass && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${chip.dotClass}`} />}
                  <span>{chip.label}</span>
                  <span className="tabular-nums opacity-70">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Articles */}
      {showSkeleton ? (
        <div aria-busy="true" className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          <p className="sr-only" aria-live="polite">
            Chargement des articles…
          </p>
          <DispatchCardSkeleton lead />
          {Array.from({ length: 6 }, (_, i) => (
            <DispatchCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-3 px-6 py-12 rounded-2xl bg-surface-container-low border border-surface-container-high">
          <span className="w-14 h-14 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[28px]">
              {isOffline ? 'cloud_off' : feed.error && dispatches.length === 0 ? 'error' : 'inbox'}
            </span>
          </span>
          <h2 className="font-display text-xl font-semibold text-on-surface">
            {isOffline
              ? 'Aucun article disponible hors-ligne'
              : feed.error && dispatches.length === 0
              ? 'Actualités indisponibles'
              : dispatches.length > 0
              ? 'Aucun article ne correspond'
              : 'Aucun article'}
          </h2>
          {feed.error && !isOffline && dispatches.length === 0 ? (
            <FeedErrorInfo
              error={feed.error}
              failure={feed.failure}
              nextRetryAt={feed.nextRetryAt}
              isLoading={feed.isLoading}
            />
          ) : (
            <p className="font-serif text-sm text-on-surface-variant max-w-md leading-relaxed">
              {isOffline
                ? 'Aucun article n’est archivé ou en cache sur cet appareil. Repassez en ligne et actualisez.'
                : dispatches.length > 0
                ? 'Modifiez la recherche, la source ou la période.'
                : 'Toutes les sources sont peut-être masquées : vérifiez l’onglet Sources.'}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {dispatches.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedSource('all');
                  setTimeWindow('all');
                }}
                className={primaryButton}
              >
                Effacer la recherche
              </button>
            ) : (
              !isOffline && (
                <>
                  <button type="button" onClick={onRefresh} disabled={feed.isLoading} className={primaryButton}>
                    {feed.isLoading ? 'Nouvel essai…' : 'Réessayer'}
                  </button>
                  {onOpenSources && !feed.error && (
                    <button
                      type="button"
                      onClick={onOpenSources}
                      className="h-9 px-4 rounded-lg border border-surface-container-high text-on-surface font-sans text-xs font-semibold hover:bg-surface-container-high transition-colors"
                    >
                      Choisir les sources
                    </button>
                  )}
                </>
              )
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {lead && (
            <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
              <DispatchCard
                variant="lead"
                dispatch={lead}
                isSaved={favorites.includes(lead.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectDispatch}
                now={now}
                showProvenance={isOffline}
              />
            </div>
          )}
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label} className="flex flex-col gap-3">
              <h2 className="flex items-center gap-3 font-sans text-xs font-semibold uppercase tracking-[0.12em] text-on-surface-variant after:h-px after:flex-1 after:bg-surface-container-high">
                {group.label}
              </h2>
              <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
                {group.items.map((d) => (
                  <DispatchCard
                    key={d.id}
                    dispatch={d}
                    isSaved={favorites.includes(d.id)}
                    onToggleFavorite={onToggleFavorite}
                    onSelect={onSelectDispatch}
                    now={now}
                    showProvenance={isOffline}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="pt-2 text-center font-sans text-xs text-outline">
        {favorites.length} favori(s) · {archivedCount} archive(s) · {cachedCount} en cache 24 h — conservés uniquement
        sur cet appareil, sans cookie ni traçage.
      </p>
    </div>
  );
};
