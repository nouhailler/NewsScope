import React, { useEffect, useState } from 'react';
import { Dispatch } from '../types';
import { sourceDotClass } from '../utils/sourceStyle';
import { formatLocalDateTime, formatRelativeShort, parseTimestamp } from '../utils/timeFormat';

interface DetailViewProps {
  dispatch: Dispatch | null | undefined;
  isFavorite: boolean;
  isArchived?: boolean;
  onToggleFavorite: () => void;
  onArchive?: (dispatch: Dispatch) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
  onBack: () => void;
  onGoToFavorites: () => void;
}

const actionButton =
  'w-10 h-10 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors';

export const DetailView: React.FC<DetailViewProps> = ({
  dispatch,
  isFavorite,
  isArchived = false,
  onToggleFavorite,
  onArchive,
  onUnarchive,
  onBack,
  onGoToFavorites,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setFeedback(null);
    setImageFailed(false);
  }, [dispatch?.id]);

  if (!dispatch) {
    return (
      <div className="flex flex-col w-full max-w-3xl mx-auto px-4 py-16 text-center items-center gap-4">
        <h2 className="font-display text-xl font-semibold text-on-surface">Aucun article sélectionné</h2>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            arrow_back
          </span>
          Retour au flux
        </button>
      </div>
    );
  }

  const date = parseTimestamp(dispatch.publishedAt ?? undefined);

  const handleShare = async () => {
    try {
      await navigator.clipboard?.writeText(dispatch.url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setFeedback('Copie du lien impossible dans ce navigateur.');
    }
  };

  const handleArchiveToggle = async () => {
    if (isArchived) {
      await onUnarchive?.(dispatch.id);
      setFeedback('Article retiré des archives.');
    } else {
      await onArchive?.(dispatch);
      setFeedback('Article archivé sur cet appareil, sans expiration.');
    }
  };

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-4 sm:px-6 gap-6 pb-28 pt-1">
      <div className="flex items-center justify-between -mx-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 h-10 px-2 rounded-lg font-sans text-sm font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
            arrow_back
          </span>
          Retour au flux
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Retirer des favoris' : 'Mettre en favoris'}
            aria-pressed={isFavorite}
            className={isFavorite ? `${actionButton} !text-secondary-container` : actionButton}
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[22px]"
              style={{ fontVariationSettings: isFavorite ? "'FILL' 1" : "'FILL' 0" }}
            >
              bookmark
            </span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Copier le lien de l’article"
            title={copiedLink ? 'Lien copié' : 'Copier le lien'}
            className={actionButton}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[21px]">
              {copiedLink ? 'done' : 'link'}
            </span>
          </button>
        </div>
      </div>

      <article className="flex flex-col gap-4">
        <p className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold uppercase tracking-wider text-on-surface">
          <span aria-hidden="true" className={`w-2 h-2 rounded-full ${sourceDotClass(dispatch.sourceId)}`} />
          {dispatch.sourceName}
        </p>

        <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-[1.15] tracking-tight text-on-surface text-balance">
          {dispatch.title}
        </h1>

        <p className="font-sans text-sm text-on-surface-variant">
          {date ? (
            <>
              <time dateTime={date.toISOString()}>{formatLocalDateTime(date)}</time>
              <span aria-hidden="true"> · </span>
              {formatRelativeShort(date)}
            </>
          ) : (
            'Date non fournie par la source'
          )}
        </p>

        {dispatch.image && !imageFailed && (
          <figure className="flex flex-col gap-1.5 -mx-4 sm:mx-0">
            <img
              src={dispatch.image}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full aspect-[16/9] object-cover sm:rounded-xl bg-surface-container-high"
            />
            <figcaption className="px-4 sm:px-0 font-sans text-xs text-outline">Image : {dispatch.site}</figcaption>
          </figure>
        )}

        {dispatch.summary && <p className="font-serif text-lg leading-relaxed text-on-surface">{dispatch.summary}</p>}

        <div className="flex flex-col gap-2 pt-1">
          <a
            href={dispatch.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-xl bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Lire l’article sur {dispatch.site}
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              open_in_new
            </span>
          </a>
          <p className="font-sans text-xs text-outline text-center">
            Titre et chapô issus du flux RSS public de {dispatch.sourceName} ; l’article complet reste sur son site.
          </p>
        </div>
      </article>

      {isFavorite && (
        <aside className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-surface-container-high font-sans text-sm">
          <span className="text-on-surface">Enregistré dans vos favoris, lisible hors-ligne</span>
          <button
            type="button"
            onClick={onGoToFavorites}
            className="shrink-0 h-8 px-3 rounded-lg text-primary font-semibold hover:bg-surface-container-high transition-colors"
          >
            Voir
          </button>
        </aside>
      )}

      <section
        aria-label="Sur cet appareil"
        className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-surface-container-low border border-surface-container-high font-sans text-sm"
      >
        <div className="min-w-0">
          <p className="font-medium text-on-surface">Sur cet appareil</p>
          <p className="text-xs text-on-surface-variant">
            {isArchived ? 'Archivé sans expiration' : 'En cache 24 h après réception'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleArchiveToggle}
          className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high hover:bg-surface-container-high transition-colors ${
            isArchived ? 'text-success' : 'text-on-surface'
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
            {isArchived ? 'inventory_2' : 'archive'}
          </span>
          {isArchived ? 'Archivé ✓' : 'Archiver'}
        </button>
        {feedback && (
          <p role="status" className="w-full text-xs text-primary">
            {feedback}
          </p>
        )}
      </section>
    </div>
  );
};
