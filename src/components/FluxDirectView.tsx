import React, { useEffect, useId, useMemo, useState } from 'react';
import { Dispatch, DataSourceMode, LiveFetchState, SourceScope } from '../types';
import { DispatchCard, DispatchCardSkeleton } from './DispatchCard';
import { chipLabelFor, getSourceInfo } from '../utils/sourceStyle';
import { getDayGroup, parseTimestamp } from '../utils/timeFormat';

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

type Tone = 'live' | 'loading' | 'warning' | 'error' | 'offline' | 'demo';

const TONE_DOT: Record<Tone, string> = {
  live: 'bg-success',
  loading: 'bg-primary-container',
  warning: 'bg-warning',
  error: 'bg-danger',
  offline: 'bg-warning',
  demo: 'bg-warning',
};

/** Rafraîchit l'heure de référence chaque minute pour garder les « il y a … » exacts */
function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const Segmented = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) => (
  <div
    role="group"
    aria-label={label}
    className="inline-flex p-0.5 rounded-lg bg-surface-container border border-surface-container-high"
  >
    {options.map((opt) => (
      <button
        key={opt.id}
        type="button"
        aria-pressed={value === opt.id}
        onClick={() => onChange(opt.id)}
        className={`h-7 px-2.5 rounded-md font-sans text-xs font-medium whitespace-nowrap transition-colors ${
          value === opt.id
            ? 'bg-surface-container-highest light:bg-surface-container-low text-on-surface shadow-sm'
            : 'text-on-surface-variant hover:text-on-surface'
        }`}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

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
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'recent' | 'relevance'>('recent');
  const [timeWindow, setTimeWindow] = useState<'all' | '24h' | '7j' | '30j'>('all');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const now = useNow();

  const isLive = dataMode === 'live' && !isOffline;

  // Puces de sources construites à partir des dépêches réellement présentes
  const sourceChips = useMemo(() => {
    const map = new Map<string, { key: string; label: string; dotClass: string; count: number }>();
    for (const d of dispatches) {
      const info = getSourceInfo(d);
      const entry = map.get(info.key);
      if (entry) entry.count += 1;
      else map.set(info.key, { key: info.key, label: chipLabelFor(info), dotClass: info.dotClass, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.key === 'third-party') return 1;
      if (b.key === 'third-party') return -1;
      return b.count - a.count || a.label.localeCompare(b.label, 'fr');
    });
  }, [dispatches]);

  // La source sélectionnée peut disparaître après une actualisation
  useEffect(() => {
    if (selectedSource !== 'all' && !sourceChips.some((c) => c.key === selectedSource)) {
      setSelectedSource('all');
    }
  }, [sourceChips, selectedSource]);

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
      if (selectedSource !== 'all' && getSourceInfo(d).key !== selectedSource) return false;
      if (maxAgeMs !== null && !d.isMock) {
        const parsed = Date.parse(d.timestamp);
        if (!Number.isNaN(parsed) && nowMs - parsed > maxAgeMs) return false;
      }
      if (queryLower) {
        const haystack = [d.title, d.excerpt, d.category, d.sourceDomain || '', d.agencyLabel, ...d.thematicTags]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(queryLower)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'relevance') {
        if (a.isCanonical !== b.isCanonical) return a.isCanonical ? -1 : 1;
        if (queryLower) {
          const aHit = a.title.toLowerCase().includes(queryLower) ? 1 : 0;
          const bHit = b.title.toLowerCase().includes(queryLower) ? 1 : 0;
          if (aHit !== bHit) return bHit - aHit;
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
  }, [dispatches, selectedSource, searchQuery, sortMode, timeWindow]);

  const lead = filteredDispatches[0];
  const groups = useMemo(() => {
    const rest = filteredDispatches.slice(1);
    if (sortMode !== 'recent') return [{ key: 'all', label: null as string | null, items: rest }];
    const out: { key: string; label: string | null; items: Dispatch[] }[] = [];
    for (const d of rest) {
      const g = d.isMock
        ? { key: 'demo', label: 'Jeu de démonstration' }
        : getDayGroup(parseTimestamp(d.timestamp), now);
      const last = out[out.length - 1];
      if (last && last.key === g.key) last.items.push(d);
      else out.push({ key: g.key, label: g.label, items: [d] });
    }
    return out;
  }, [filteredDispatches, sortMode, now]);

  const lastSyncLabel = (() => {
    const ref = liveState.lastSuccessfulSyncTime || (lastSyncTime ? new Date(lastSyncTime) : null);
    if (!ref || Number.isNaN(ref.getTime())) return null;
    return ref.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  })();

  const hasLiveError = isLive && Boolean(liveState.lastError || liveState.rateLimited);
  const filteredOutByThirdParty = isLive && excludeThirdParty && rawLiveCount > 0 && dispatches.length === 0;

  // Barre d'état : un titre, une ligne de contexte, une couleur
  const tone: Tone = isOffline
    ? 'offline'
    : dataMode === 'demo'
    ? 'demo'
    : liveState.isLoading
    ? 'loading'
    : liveState.rateLimited
    ? 'warning'
    : liveState.lastError
    ? 'error'
    : 'live';

  const statusTitle = isOffline
    ? `Hors-ligne · ${dispatches.length} article${dispatches.length > 1 ? 's' : ''}`
    : dataMode === 'demo'
    ? 'Mode démo'
    : liveState.isLoading
    ? 'Actualisation…'
    : liveState.rateLimited
    ? 'Limite de débit GDELT'
    : liveState.lastError
    ? 'Erreur de connexion à GDELT'
    : `En direct · ${dispatches.length} article${dispatches.length > 1 ? 's' : ''}`;

  const hiddenThirdParty = isLive && rawLiveCount > dispatches.length ? rawLiveCount - dispatches.length : 0;

  const statusDetail = isOffline
    ? `${archivedCount} archive(s) · ${cachedCount} en cache 24 h, sur cet appareil`
    : dataMode === 'demo'
    ? 'Données fictives, isolées du flux réel'
    : liveState.isLoading
    ? 'Interrogation de GDELT DOC 2.0'
    : liveState.lastError
    ? liveState.lastError
    : [
        lastSyncLabel ? `Mis à jour à ${lastSyncLabel}` : 'Prêt',
        SCOPE_LABEL[sourceScope],
        hiddenThirdParty > 0 ? `${hiddenThirdParty} tierce(s) masquée(s)` : null,
        autoRefresh ? 'auto 5 min' : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const emptyTitle = isOffline
    ? 'Aucune dépêche disponible hors-ligne'
    : liveState.rateLimited
    ? 'Limitation de débit GDELT active (HTTP 429)'
    : liveState.lastError
    ? 'Erreur lors de la requête GDELT'
    : filteredOutByThirdParty
    ? 'Dépêches masquées par le filtre strict d’agences'
    : dispatches.length > 0
    ? 'Aucune dépêche ne correspond à votre recherche'
    : 'Aucune dépêche trouvée';

  const emptyText = isOffline
    ? 'Aucun article réel n’est archivé ou mis en cache (24 h) sur cet appareil. Repassez en ligne et actualisez pour en enregistrer.'
    : liveState.rateLimited
    ? liveState.lastError ||
      'GDELT impose un délai minimal de 5 secondes entre deux requêtes. Patientez avant de relancer.'
    : liveState.lastError
    ? liveState.lastError
    : filteredOutByThirdParty
    ? `${rawLiveCount} article(s) reçu(s) de GDELT proviennent de domaines tiers et sont exclus par l’option « Exclure les rediffusions tierces ».`
    : dispatches.length > 0
    ? 'Modifiez la recherche, la source ou la période sélectionnée.'
    : dataMode === 'live'
    ? sourceScope === 'all'
      ? 'GDELT n’a renvoyé aucun résultat : essayez des mots-clés plus généraux ou une période plus large.'
      : `GDELT n’a renvoyé aucun résultat pour le périmètre « ${SCOPE_LABEL[sourceScope]} ». Les sites d’agences (Reuters, Bloomberg, AFP) sont peu indexés par GDELT : élargissez les sources.`
    : 'Aucune dépêche de démonstration ne correspond à votre filtre.';

  const canWiden =
    isLive &&
    dispatches.length === 0 &&
    !filteredOutByThirdParty &&
    !liveState.lastError &&
    !liveState.rateLimited &&
    Boolean(onWidenSources);

  const showSkeleton = liveState.isLoading && dispatches.length === 0 && isLive;
  const showProvenance = isOffline || dataMode === 'demo';

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto px-3 sm:px-6 gap-4 pb-24 pt-1">
      {/* 1. Barre d'état compacte */}
      <section
        aria-label="État du flux"
        className="relative overflow-hidden rounded-xl bg-surface-container-low border border-surface-container-high light:shadow-sm"
      >
        {isRefreshing && (
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-primary-container animate-pulse" />
        )}
        <div className="flex items-center gap-2 sm:gap-3 p-3 sm:px-4">
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            {(tone === 'live' || tone === 'loading') && (
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping ${TONE_DOT[tone]}`}
              />
            )}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${TONE_DOT[tone]}`} />
          </span>
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="font-sans text-sm font-semibold text-on-surface truncate">{statusTitle}</p>
            <p
              className={`font-sans text-xs truncate ${
                tone === 'error' ? 'text-danger' : tone === 'warning' ? 'text-warning' : 'text-on-surface-variant'
              }`}
              title={statusDetail}
            >
              {statusDetail}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleDataMode}
            aria-label={dataMode === 'live' ? 'Passer en Mode Démo' : 'Passer en GDELT Direct'}
            title={
              dataMode === 'live' ? 'Afficher le jeu de démonstration (données fictives)' : 'Revenir au flux réel GDELT'
            }
            className="inline-flex items-center gap-1 h-9 px-2 sm:px-2.5 rounded-lg font-sans text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              {dataMode === 'live' ? 'science' : 'rss_feed'}
            </span>
            <span className="hidden sm:inline">{dataMode === 'live' ? 'Démo' : 'Direct'}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || isOffline}
            aria-label="Actualiser le flux"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`material-symbols-outlined text-[18px] ${isRefreshing ? 'animate-spin' : ''}`}
            >
              refresh
            </span>
            <span className="hidden sm:inline">{isRefreshing ? 'Actualisation…' : 'Actualiser'}</span>
          </button>

          <button
            type="button"
            onClick={() => setOptionsOpen((v) => !v)}
            aria-expanded={optionsOpen}
            aria-controls={optionsId}
            aria-label="Options du flux"
            className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center transition-colors ${
              optionsOpen
                ? 'bg-surface-container-high text-on-surface'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              {optionsOpen ? 'expand_less' : 'more_horiz'}
            </span>
          </button>
        </div>

        {optionsOpen && (
          <div
            id={optionsId}
            className="grid gap-3 sm:grid-cols-2 px-3 sm:px-4 py-3 border-t border-surface-container-high bg-surface-container-lowest/60 font-sans text-xs text-on-surface-variant"
          >
            <dl className="space-y-1.5">
              <div className="flex justify-between gap-3">
                <dt>Source</dt>
                <dd className="text-on-surface font-medium text-right">
                  {isOffline ? 'IndexedDB (hors-ligne)' : dataMode === 'live' ? 'GDELT DOC 2.0' : 'Jeu de démonstration'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Périmètre</dt>
                <dd data-testid="source-scope-label" className="text-on-surface font-medium text-right">
                  {SCOPE_LABEL[sourceScope]}
                </dd>
              </div>
              {isLive && liveState.lastResponseTimeMs !== null && (
                <div className="flex justify-between gap-3">
                  <dt>Dernière réponse</dt>
                  <dd className="font-mono text-on-surface text-right">
                    {liveState.lastResponseTimeMs} ms · HTTP {liveState.lastResponseStatus ?? '—'}
                    {liveState.isProxy ? ' · proxy' : ''}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt>Stockage local</dt>
                <dd className="text-on-surface font-medium text-right">
                  {favorites.length} favori(s) · {archivedCount} archive(s) · {cachedCount} en cache
                </dd>
              </div>
            </dl>
            <div className="flex flex-col gap-2 sm:items-end">
              {onToggleAutoRefresh && isLive && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoRefresh}
                  onClick={onToggleAutoRefresh}
                  className="inline-flex items-center justify-between sm:justify-end gap-3 h-9 px-3 rounded-lg border border-surface-container-high text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span>Auto-actualisation (5 min)</span>
                  <span
                    aria-hidden="true"
                    className={`w-8 h-5 rounded-full p-0.5 transition-colors ${
                      autoRefresh ? 'bg-primary-container' : 'bg-surface-container-highest'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-surface-container-low shadow transition-transform ${
                        autoRefresh ? 'translate-x-3' : ''
                      }`}
                    />
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenDiagnostic}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                  monitor_heart
                </span>
                Diagnostic réseau
              </button>
            </div>
            {isLive && liveState.lastQuery && (
              <p className="sm:col-span-2 font-mono text-[11px] text-outline break-all">
                Requête : {liveState.lastQuery}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Avertissements de construction de requête */}
      {isLive && (liveState.queryWarnings?.length ?? 0) > 0 && (
        <ul className="-mt-2 px-1 space-y-0.5 font-sans text-xs text-warning">
          {liveState.queryWarnings!.map((w) => (
            <li key={w} className="flex gap-1.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
                warning
              </span>
              {w}
            </li>
          ))}
        </ul>
      )}

      {/* Erreur non destructive : les dépêches déjà chargées restent affichées */}
      {hasLiveError && dispatches.length > 0 && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-danger/10 border border-danger/30 text-danger font-sans text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
              error
            </span>
            <span className="truncate">
              {liveState.lastError || 'Limitation de débit GDELT'} — les dépêches précédentes restent affichées.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenDiagnostic}
            className="shrink-0 h-7 px-2.5 rounded-md bg-danger/15 hover:bg-danger/25 font-semibold transition-colors"
          >
            Détails
          </button>
        </div>
      )}

      {/* Bandeau permanent du mode démonstration */}
      {dataMode === 'demo' && !isOffline && (
        <div className="flex items-start gap-3 px-3 py-2.5 rounded-xl bg-warning/10 border border-warning/30 font-sans text-xs">
          <span aria-hidden="true" className="material-symbols-outlined text-warning text-[20px] shrink-0">
            science
          </span>
          <p className="leading-relaxed text-on-surface">
            <strong className="text-warning">Mode Démonstration Actif</strong> — dépêches fictives, isolées du flux
            réel ; leurs favoris ne sont jamais mélangés aux vôtres.
          </p>
        </div>
      )}

      {/* 2. Recherche, tri, période et sources */}
      <section aria-label="Affiner l’affichage" className="flex flex-col gap-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <label className="relative flex-1 flex items-center">
            <span className="sr-only">Rechercher dans les dépêches affichées</span>
            <span aria-hidden="true" className="material-symbols-outlined absolute left-3 text-[19px] text-outline">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher dans les dépêches affichées…"
              className="w-full h-10 pl-10 pr-3 rounded-lg bg-surface-container-low border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors"
            />
          </label>
          <div className="flex items-center justify-between md:justify-end gap-2">
            <Segmented
              label="Tri des dépêches"
              value={sortMode}
              onChange={setSortMode}
              options={[
                { id: 'recent', label: 'Récentes' },
                { id: 'relevance', label: 'Pertinence' },
              ]}
            />
            <Segmented
              label="Période affichée"
              value={timeWindow}
              onChange={setTimeWindow}
              options={[
                { id: 'all', label: 'Tout' },
                { id: '24h', label: '24 h' },
                { id: '7j', label: '7 j' },
                { id: '30j', label: '30 j' },
              ]}
            />
          </div>
        </div>

        {sourceChips.length > 1 && (
          <div
            role="group"
            aria-label="Filtrer par source"
            className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0 pb-0.5"
          >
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

      {/* 3. Dépêches */}
      {showSkeleton ? (
        <div aria-busy="true" className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          <p className="sr-only" aria-live="polite">
            Interrogation de GDELT DOC 2.0 en cours...
          </p>
          <DispatchCardSkeleton lead />
          {Array.from({ length: 6 }, (_, i) => (
            <DispatchCardSkeleton key={i} />
          ))}
        </div>
      ) : filteredDispatches.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-3 px-6 py-12 rounded-2xl bg-surface-container-low border border-surface-container-high">
          <span className="w-14 h-14 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[28px]">
              {isOffline ? 'cloud_off' : liveState.rateLimited ? 'timer' : liveState.lastError ? 'error' : 'inbox'}
            </span>
          </span>
          <h2 className="font-display text-xl font-semibold text-on-surface">{emptyTitle}</h2>
          <p className="font-serif text-sm text-on-surface-variant max-w-md leading-relaxed">{emptyText}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {filteredOutByThirdParty && onDisableStrictFilter && (
              <button
                type="button"
                onClick={onDisableStrictFilter}
                className="h-9 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Afficher toutes les sources reçues
              </button>
            )}
            {canWiden && (
              <button
                type="button"
                onClick={onWidenSources}
                disabled={isRefreshing}
                className="h-9 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {sourceScope === 'agencies' ? 'Élargir à la presse internationale' : 'Élargir à toutes les sources'}
              </button>
            )}
            {dispatches.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedSource('all');
                  setTimeWindow('all');
                }}
                className="h-9 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Effacer les filtres d’affichage
              </button>
            )}
            {!isOffline && dispatches.length === 0 && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing || !!liveState.rateLimited}
                className="h-9 px-4 rounded-lg border border-surface-container-high text-on-surface font-sans text-xs font-semibold hover:bg-surface-container-high transition-colors disabled:opacity-50"
              >
                {liveState.rateLimited ? 'Cooldown en cours…' : 'Relancer la requête'}
              </button>
            )}
            {isLive && dispatches.length === 0 && (
              <button
                type="button"
                onClick={onToggleDataMode}
                className="h-9 px-4 rounded-lg border border-surface-container-high text-on-surface font-sans text-xs font-semibold hover:bg-surface-container-high transition-colors"
              >
                Basculer en Mode Démo
              </button>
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
                showProvenance={showProvenance}
              />
            </div>
          )}
          {groups
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <section key={group.key} aria-label={group.label ?? 'Autres dépêches'} className="flex flex-col gap-3">
                {group.label && (
                  <h2 className="flex items-center gap-3 font-sans text-xs font-semibold uppercase tracking-[0.12em] text-on-surface-variant after:h-px after:flex-1 after:bg-surface-container-high">
                    {group.label}
                  </h2>
                )}
                <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((dispatch) => (
                    <DispatchCard
                      key={dispatch.id}
                      dispatch={dispatch}
                      isSaved={favorites.includes(dispatch.id)}
                      onToggleFavorite={onToggleFavorite}
                      onSelect={onSelectDispatch}
                      now={now}
                      showProvenance={showProvenance}
                    />
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}

      {/* 4. Pied de page discret */}
      <p className="pt-2 text-center font-sans text-xs text-outline">
        {favorites.length} favori(s) · {archivedCount} archive(s) · {cachedCount} en cache 24 h — conservés uniquement
        sur cet appareil, sans cookie ni traçage.
      </p>
    </div>
  );
};
