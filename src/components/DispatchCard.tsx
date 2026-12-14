import React, { useState } from 'react';
import { Dispatch } from '../types';
import { getSourceInfo, toDisplayName } from '../utils/sourceStyle';
import {
  formatLocalDateTime,
  formatRelativeShort,
  isBreaking,
  parseTimestamp,
} from '../utils/timeFormat';

const PROVENANCE_TAG: Partial<
  Record<Dispatch['provenance'], { label: string; icon: string; cls: string }>
> = {
  archive: { label: 'Archive', icon: 'inventory_2', cls: 'text-success' },
  cache: { label: 'Cache 24 h', icon: 'cached', cls: 'text-on-surface-variant' },
  demo: { label: 'Démo', icon: 'science', cls: 'text-warning' },
};

export interface DispatchCardProps {
  dispatch: Dispatch;
  isSaved: boolean;
  onToggleFavorite: (id: string) => void;
  onSelect: (id: string) => void;
  /** « lead » : article à la une, grand format */
  variant?: 'lead' | 'standard';
  now?: Date;
  /** Affiche l'étiquette de provenance (archive, cache, démo) */
  showProvenance?: boolean;
}

/** Ligne source · heure, commune aux deux formats de carte */
const SourceMeta: React.FC<{ dispatch: Dispatch; now: Date }> = ({ dispatch, now }) => {
  const source = getSourceInfo(dispatch);
  const date = parseTimestamp(dispatch.timestamp);
  const breaking = !dispatch.isMock && isBreaking(date, now);
  return (
    <div className="flex items-center gap-1.5 min-w-0 font-sans text-xs">
      <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${source.dotClass}`} />
      <span className={`font-semibold uppercase tracking-wider text-[11px] truncate ${source.textClass}`}>
        {toDisplayName(source.label)}
      </span>
      <span aria-hidden="true" className="text-outline">
        ·
      </span>
      <time
        dateTime={date?.toISOString()}
        title={formatLocalDateTime(date)}
        className="text-on-surface-variant whitespace-nowrap"
      >
        {dispatch.isMock ? 'Démo' : formatRelativeShort(date, now)}
      </time>
      {breaking && (
        <span className="inline-flex items-center gap-1 ml-0.5 px-1.5 py-px rounded-full bg-success/15 text-success text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          Nouveau
        </span>
      )}
    </div>
  );
};

const BookmarkButton: React.FC<{ dispatch: Dispatch; isSaved: boolean; onToggle: () => void }> = ({
  dispatch,
  isSaved,
  onToggle,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={isSaved ? 'Retirer des favoris' : 'Ajouter aux favoris'}
    aria-pressed={isSaved}
    title={
      dispatch.isMock
        ? 'Favori de démonstration (isolé du flux réel)'
        : isSaved
        ? 'Retirer des favoris'
        : 'Ajouter aux favoris (disponible hors-ligne)'
    }
    className={`relative z-10 shrink-0 w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center transition-colors ${
      isSaved
        ? 'text-secondary bg-secondary-container/15'
        : 'text-on-surface-variant hover:text-secondary hover:bg-surface-container-high'
    }`}
  >
    <span
      aria-hidden="true"
      className="material-symbols-outlined text-[20px]"
      style={{ fontVariationSettings: isSaved ? "'FILL' 1" : "'FILL' 0" }}
    >
      bookmark
    </span>
  </button>
);

/**
 * Carte d'article du flux : image, source, heure relative et titre.
 * Toute la carte est cliquable (lien étiré sur le titre) ; le bouton favori reste indépendant.
 */
export const DispatchCard: React.FC<DispatchCardProps> = ({
  dispatch,
  isSaved,
  onToggleFavorite,
  onSelect,
  variant = 'standard',
  now = new Date(),
  showProvenance = false,
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const source = getSourceInfo(dispatch);
  const showImage = Boolean(dispatch.mediaImage) && !imageFailed;
  const provenanceTag = showProvenance ? PROVENANCE_TAG[dispatch.provenance] : undefined;
  const isLead = variant === 'lead';

  const image = showImage ? (
    <img
      src={dispatch.mediaImage}
      alt=""
      loading={isLead ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImageFailed(true)}
      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
    />
  ) : null;

  const titleButton = (
    <button
      type="button"
      onClick={() => onSelect(dispatch.id)}
      className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:text-primary transition-colors"
    >
      {dispatch.title}
    </button>
  );

  const extras = (
    <>
      {dispatch.isThirdPartyMention && (
        <p className="flex items-center gap-1 font-sans text-[11px] font-medium text-warning">
          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
            info
          </span>
          Rediffusion tierce : origine non vérifiée
        </p>
      )}
      {dispatch.marketMetric && (
        <p className="font-mono text-[11px] text-on-surface-variant">
          {dispatch.marketMetric.label} :{' '}
          <strong className="text-on-surface">{dispatch.marketMetric.value}</strong>{' '}
          <span className={dispatch.marketMetric.isPositive ? 'text-success' : 'text-danger'}>
            {dispatch.marketMetric.change}
          </span>
        </p>
      )}
    </>
  );

  const footer = (
    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
      <div className="flex items-center gap-2 min-w-0 font-mono text-[11px] text-outline">
        {provenanceTag && (
          <span className={`inline-flex items-center gap-0.5 font-sans font-semibold ${provenanceTag.cls}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[13px]">
              {provenanceTag.icon}
            </span>
            {provenanceTag.label}
          </span>
        )}
        <span className="truncate">{source.domain}</span>
      </div>
      <BookmarkButton
        dispatch={dispatch}
        isSaved={isSaved}
        onToggle={() => onToggleFavorite(dispatch.id)}
      />
    </div>
  );

  if (isLead) {
    return (
      <article
        className={`group relative overflow-hidden rounded-2xl bg-surface-container-low border border-surface-container-high hover:border-outline-variant transition-colors light:shadow-sm md:col-span-2 xl:col-span-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-container ${
          showImage ? 'md:grid md:grid-cols-[3fr_2fr]' : ''
        }`}
      >
        {showImage && (
          <div className="aspect-[16/9] md:aspect-auto md:h-full md:min-h-[300px] overflow-hidden bg-surface-container">
            {image}
          </div>
        )}
        <div className="flex flex-col gap-2.5 p-4 sm:p-5 md:p-7 md:justify-center">
          <span className="font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
            À la une
          </span>
          <SourceMeta dispatch={dispatch} now={now} />
          <h2 className="font-display text-[24px] sm:text-[28px] lg:text-[32px] leading-[1.15] font-semibold tracking-tight text-on-surface">
            {titleButton}
          </h2>
          {extras}
          {footer}
        </div>
      </article>
    );
  }

  return (
    <article className="group relative flex gap-3 p-3 sm:p-3.5 md:p-0 md:flex-col rounded-xl bg-surface-container-low border border-surface-container-high hover:border-outline-variant transition-colors light:shadow-sm overflow-hidden has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-container">
      {showImage && (
        <div className="order-last md:order-first shrink-0 w-[88px] h-[88px] sm:w-28 sm:h-28 md:w-full md:h-auto md:aspect-[16/9] rounded-lg md:rounded-none overflow-hidden bg-surface-container">
          {image}
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col gap-1.5 md:p-4">
        <SourceMeta dispatch={dispatch} now={now} />
        <h3 className="font-display text-[16.5px] sm:text-[18px] leading-snug font-semibold text-on-surface line-clamp-4 md:line-clamp-3">
          {titleButton}
        </h3>
        {extras}
        {footer}
      </div>
    </article>
  );
};

/** Squelette de carte affiché pendant le premier chargement */
export const DispatchCardSkeleton: React.FC<{ lead?: boolean }> = ({ lead = false }) =>
  lead ? (
    <div className="rounded-2xl border border-surface-container-high bg-surface-container-low overflow-hidden md:col-span-2 xl:col-span-3 md:grid md:grid-cols-[3fr_2fr] animate-shimmer">
      <div className="aspect-[16/9] md:aspect-auto md:min-h-[300px] bg-surface-container-high" />
      <div className="p-5 md:p-7 space-y-3">
        <div className="h-3 w-20 rounded bg-surface-container-high" />
        <div className="h-3 w-40 rounded bg-surface-container-high" />
        <div className="h-7 w-full rounded bg-surface-container-high" />
        <div className="h-7 w-2/3 rounded bg-surface-container-high" />
      </div>
    </div>
  ) : (
    <div className="flex md:flex-col gap-3 p-3 md:p-0 rounded-xl border border-surface-container-high bg-surface-container-low overflow-hidden animate-shimmer">
      <div className="order-last md:order-first shrink-0 w-[88px] h-[88px] md:w-full md:h-auto md:aspect-[16/9] rounded-lg md:rounded-none bg-surface-container-high" />
      <div className="flex-1 space-y-2.5 md:p-4">
        <div className="h-3 w-28 rounded bg-surface-container-high" />
        <div className="h-4 w-full rounded bg-surface-container-high" />
        <div className="h-4 w-4/5 rounded bg-surface-container-high" />
      </div>
    </div>
  );
