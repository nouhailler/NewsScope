import React, { useEffect, useState } from 'react';
import { Dispatch } from '../types';
import { calculateSha256 } from '../services/gdeltNormalizer';
import { getSourceInfo, hasEditorialExcerpt } from '../utils/sourceStyle';
import { formatLocalDateTime, formatRelativeShort, parseTimestamp } from '../utils/timeFormat';

interface DetailViewProps {
  dispatch: Dispatch | null | undefined;
  isFavorite: boolean;
  isArchived?: boolean;
  onToggleFavorite: () => void;
  onArchive?: (dispatch: Dispatch) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
  onRemoveFromCache?: (id: string) => Promise<boolean>;
  onBack: () => void;
  onOpenJsonInspector: () => void;
  onGoToFavorites: () => void;
}

const PROVENANCE_CHIP: Record<string, { label: string; icon: string; cls: string; help: string }> = {
  agency: {
    label: 'Agence vérifiée',
    icon: 'verified',
    cls: 'bg-success/12 text-success border-success/30',
    help: 'Publiée sur le domaine officiel de l’agence.',
  },
  press: {
    label: 'Presse',
    icon: 'newspaper',
    cls: 'bg-surface-container-high text-on-surface-variant border-surface-container-highest',
    help: 'Article d’un titre de presse reconnu, indexé par GDELT.',
  },
  'third-party': {
    label: 'Rediffusion tierce',
    icon: 'swap_horiz',
    cls: 'bg-warning/12 text-warning border-warning/30',
    help: 'Domaine tiers : l’origine du contenu n’est pas vérifiée.',
  },
  demo: {
    label: 'Démo',
    icon: 'science',
    cls: 'bg-warning/12 text-warning border-warning/30',
    help: 'Donnée fictive de démonstration.',
  },
};

const actionButton =
  'w-10 h-10 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors';

export const DetailView: React.FC<DetailViewProps> = ({
  dispatch,
  isFavorite,
  isArchived = false,
  onToggleFavorite,
  onArchive,
  onUnarchive,
  onRemoveFromCache,
  onBack,
  onOpenJsonInspector,
  onGoToFavorites,
}) => {
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [hashStatus, setHashStatus] = useState<'idle' | 'verified' | 'mismatch'>('idle');
  const [cacheFeedback, setCacheFeedback] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setHashStatus('idle');
    setCacheFeedback(null);
    setImageFailed(false);
  }, [dispatch?.id]);

  if (!dispatch) {
    return (
      <div className="flex flex-col w-full max-w-3xl mx-auto px-4 py-16 text-center items-center gap-4">
        <span className="w-14 h-14 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
          <span aria-hidden="true" className="material-symbols-outlined text-[28px]">
            feed
          </span>
        </span>
        <h2 className="font-display text-xl font-semibold text-on-surface">Aucune dépêche sélectionnée</h2>
        <p className="font-serif text-sm text-on-surface-variant max-w-md">
          Aucun article réel ou mis en cache n’est disponible. Vérifiez votre connexion ou passez en mode démo pour
          explorer l’interface.
        </p>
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

  const source = getSourceInfo(dispatch);
  const chip = PROVENANCE_CHIP[source.kind] ?? PROVENANCE_CHIP.press;
  const date = parseTimestamp(dispatch.timestamp);
  const verifiedDomain = source.domain || 'domaine inconnu';
  const safeOutboundUrl = dispatch.cleanedUrl || dispatch.canonicalUrl;
  const excerpt = dispatch.quote || dispatch.excerpt;

  const rawPayload = {
    id: dispatch.id,
    provenance: dispatch.provenance,
    is_mock: dispatch.isMock,
    gkg_id: dispatch.gkgId,
    source_domain: verifiedDomain,
    agency_detected: dispatch.agency,
    is_canonical: dispatch.isCanonical,
    is_third_party: !!dispatch.isThirdPartyMention,
    canonical_url: dispatch.canonicalUrl,
    cleaned_url: dispatch.cleanedUrl,
    sha256_hash: dispatch.sha256,
    fetched_at: dispatch.fetchedAt ?? null,
    cached_at: dispatch.cachedAt ?? null,
    archived_at: dispatch.archivedAt ?? null,
    sentiment_score: dispatch.sentimentScore ?? null,
    status: dispatch.isCanonical
      ? 'CANONICAL_AGENCY_PUBLICATION'
      : dispatch.isThirdPartyMention
      ? 'THIRD_PARTY_SYNDICATION'
      : 'UNVERIFIED_PROVENANCE',
  };

  const handleCopyPayload = () => {
    navigator.clipboard?.writeText(JSON.stringify(rawPayload, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: dispatch.title, url: safeOutboundUrl });
      } catch {
        // Annulation utilisateur
      }
    } else {
      navigator.clipboard?.writeText(safeOutboundUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleVerifyHash = () => {
    if (dispatch.isMock) {
      setHashStatus('mismatch');
      return;
    }
    const computed = calculateSha256(`${dispatch.canonicalUrl}::${dispatch.title}`);
    setHashStatus(computed === dispatch.sha256 ? 'verified' : 'mismatch');
  };

  const handleArchiveToggle = async () => {
    if (dispatch.isMock) return;
    if (isArchived) {
      await onUnarchive?.(dispatch.id);
      setCacheFeedback('Dépêche retirée des archives pérennes.');
    } else {
      await onArchive?.(dispatch);
      setCacheFeedback('Dépêche archivée durablement sur cet appareil.');
    }
  };

  const handleRemoveCacheClick = async () => {
    if (!onRemoveFromCache || dispatch.isMock) return;
    const removed = await onRemoveFromCache(dispatch.id);
    setCacheFeedback(
      removed ? 'Entrée supprimée du cache temporaire (dispatches).' : 'Impossible de supprimer cette entrée du cache.'
    );
  };

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-4 sm:px-6 gap-6 pb-28 pt-1">
      {/* Barre d'actions */}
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
            title={isFavorite ? 'Retirer des favoris' : 'Enregistrer dans les favoris'}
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
            aria-label="Partager la dépêche"
            title={copiedLink ? 'Lien copié' : 'Partager le lien assaini'}
            className={actionButton}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[21px]">
              {copiedLink ? 'done' : 'share'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenJsonInspector}
            aria-label="Ouvrir l'inspecteur JSON"
            title="Inspecteur JSON"
            className={actionButton}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[21px]">
              data_object
            </span>
          </button>
        </div>
      </div>

      {/* Article */}
      <article className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-sans text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-on-surface">
            <span aria-hidden="true" className={`w-2 h-2 rounded-full ${source.dotClass}`} />
            {source.label}
          </span>
          <span
            title={chip.help}
            className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border font-medium ${chip.cls}`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
              {chip.icon}
            </span>
            {chip.label}
          </span>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-[1.15] tracking-tight text-on-surface text-balance">
          {dispatch.title}
        </h1>

        <p className="font-sans text-sm text-on-surface-variant">
          {dispatch.isMock ? (
            'Dépêche de démonstration'
          ) : date ? (
            <>
              <time dateTime={date.toISOString()}>{formatLocalDateTime(date)}</time>
              <span aria-hidden="true"> · </span>
              {formatRelativeShort(date)}
              <span aria-hidden="true"> · </span>
              <span className="font-mono text-xs">{dispatch.utcTime}</span>
            </>
          ) : (
            dispatch.utcTime
          )}
        </p>

        {dispatch.isThirdPartyMention && (
          <p className="flex gap-2 p-3 rounded-xl bg-warning/10 border border-warning/30 font-sans text-sm text-on-surface">
            <span aria-hidden="true" className="material-symbols-outlined text-warning text-[20px] shrink-0">
              info
            </span>
            {dispatch.thirdPartyWarning ||
              'Rediffusion par un site tiers : vérifiez l’origine du contenu avant de le citer.'}
          </p>
        )}

        {dispatch.mediaImage && !imageFailed && (
          <figure className="flex flex-col gap-1.5 -mx-4 sm:mx-0">
            <img
              src={dispatch.mediaImage}
              alt={dispatch.mediaCaption || ''}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full aspect-[16/9] object-cover sm:rounded-xl bg-surface-container-high"
            />
            <figcaption className="px-4 sm:px-0 font-sans text-xs text-outline">
              {dispatch.mediaCaption ? `${dispatch.mediaCaption} · ` : ''}
              Crédit : {dispatch.mediaCredit || verifiedDomain}
            </figcaption>
          </figure>
        )}

        {hasEditorialExcerpt(excerpt) && (
          <p className="font-serif text-lg leading-relaxed text-on-surface">{excerpt}</p>
        )}

        {dispatch.marketMetric && (
          <p className="inline-flex self-start items-center gap-3 px-3 h-9 rounded-lg bg-surface-container-low border border-surface-container-high font-mono text-sm text-on-surface-variant">
            {dispatch.marketMetric.label} : <strong className="text-on-surface">{dispatch.marketMetric.value}</strong>
            <span className={dispatch.marketMetric.isPositive ? 'text-success' : 'text-danger'}>
              {dispatch.marketMetric.change}
            </span>
          </p>
        )}

        {/* Appel à l'action principal */}
        <div className="flex flex-col gap-2 pt-1">
          <a
            href={safeOutboundUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-xl bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Lire l’article sur {verifiedDomain}
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              open_in_new
            </span>
          </a>
          <p className="font-sans text-xs text-outline text-center">
            Lien assaini
            {dispatch.removedTrackersCount > 0
              ? ` : ${dispatch.removedTrackersCount} traceur(s) retiré(s)`
              : ', sans traceur'}{' '}
            · NewsScope n’affiche que les métadonnées publiques (directive UE 2019/790).
          </p>
        </div>
      </article>

      {isFavorite && (
        <aside
          aria-live="polite"
          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-surface-container-high font-sans text-sm"
        >
          <span className="flex items-center gap-2 min-w-0 text-on-surface">
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-secondary-container text-[20px]"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              bookmark_added
            </span>
            <span className="truncate">
              {dispatch.isMock ? 'Favori de démonstration (isolé)' : 'Enregistrée dans vos favoris, lisible hors-ligne'}
            </span>
          </span>
          <button
            type="button"
            onClick={onGoToFavorites}
            className="shrink-0 h-8 px-3 rounded-lg text-primary font-semibold hover:bg-surface-container-high transition-colors"
          >
            Voir
          </button>
        </aside>
      )}

      {/* Provenance et intégrité */}
      <section
        aria-labelledby="provenance-title"
        className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low border border-surface-container-high font-sans text-sm"
      >
        <h2 id="provenance-title" className="text-xs font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
          Provenance et intégrité
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-on-surface-variant">Domaine</dt>
          <dd className="text-on-surface font-medium truncate">{verifiedDomain}</dd>
          <dt className="text-on-surface-variant">Statut</dt>
          <dd className="text-on-surface">{chip.help}</dd>
          <dt className="text-on-surface-variant">Langue</dt>
          <dd className="text-on-surface">{dispatch.language ? dispatch.language.toUpperCase() : 'Non spécifiée'}</dd>
          <dt className="text-on-surface-variant">Empreinte</dt>
          <dd className="font-mono text-xs text-on-surface truncate self-center" title={dispatch.sha256}>
            {dispatch.sha256}
          </dd>
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleVerifyHash}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              fingerprint
            </span>
            Vérifier SHA-256
          </button>
          {hashStatus !== 'idle' && (
            <p
              role="status"
              className={`text-xs ${hashStatus === 'verified' ? 'text-success' : 'text-warning'}`}
            >
              {hashStatus === 'verified'
                ? 'Empreinte SHA-256 vérifiée (FIPS 180-4 exact sur URL canonique + titre).'
                : dispatch.isMock
                ? 'Donnée de démonstration : empreinte synthétique abrégée non vérifiable contre GDELT.'
                : 'Divergence détectée entre l’empreinte stockée et le recalcul local.'}
            </p>
          )}
        </div>

        <details className="group border-t border-surface-container-high pt-3">
          <summary className="flex items-center justify-between cursor-pointer text-on-surface-variant hover:text-on-surface">
            <span>Télémétrie GDELT et données brutes</span>
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[20px] transition-transform group-open:rotate-180"
            >
              expand_more
            </span>
          </summary>
          <div className="flex flex-col gap-3 pt-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
              <dt className="text-on-surface-variant">Identifiant</dt>
              <dd className="font-mono text-on-surface truncate">#{dispatch.gkgId}</dd>
              <dt className="text-on-surface-variant">Provenance</dt>
              <dd className="font-mono text-on-surface">{dispatch.provenance}</dd>
              <dt className="text-on-surface-variant">Rubrique</dt>
              <dd className="text-on-surface">{dispatch.bureauDesk || dispatch.category}</dd>
              <dt className="text-on-surface-variant">Sentiment</dt>
              <dd className="text-on-surface">
                {dispatch.sentimentScore !== undefined
                  ? dispatch.sentimentScore > 0
                    ? `+${dispatch.sentimentScore}`
                    : String(dispatch.sentimentScore)
                  : 'Non mesuré'}
              </dd>
              <dt className="text-on-surface-variant">URL</dt>
              <dd className="font-mono text-on-surface break-all">{safeOutboundUrl}</dd>
            </dl>
            <div className="flex items-center justify-between">
              <span className="text-xs text-on-surface-variant">Payload normalisé</span>
              <button
                type="button"
                onClick={handleCopyPayload}
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                  {copiedPayload ? 'done' : 'content_copy'}
                </span>
                {copiedPayload ? 'Copié !' : 'Copier payload'}
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-surface-container-lowest border border-surface-container-high font-mono text-[11px] text-on-surface-variant overflow-x-auto max-h-48 leading-relaxed">
              {JSON.stringify(rawPayload, null, 2)}
            </pre>
          </div>
        </details>
      </section>

      {/* Stockage local */}
      {!dispatch.isMock && (
        <section
          aria-label="Stockage sur cet appareil"
          className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low border border-surface-container-high font-sans text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-on-surface">Sur cet appareil</p>
              <p className="text-xs text-on-surface-variant">
                {isArchived ? 'Archivée durablement' : `Conservée en ${dispatch.provenance === 'archive' ? 'archive' : 'cache 24 h'}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleArchiveToggle}
                title={isArchived ? 'Retirer des archives pérennes' : 'Conserver sans expiration'}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high hover:bg-surface-container-high transition-colors ${
                  isArchived ? 'text-success' : 'text-on-surface'
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                  {isArchived ? 'inventory_2' : 'archive'}
                </span>
                {isArchived ? 'Archivé ✓' : 'Archiver'}
              </button>
              <button
                type="button"
                onClick={handleRemoveCacheClick}
                title="Retirer cette entrée du cache temporaire"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high text-on-surface-variant hover:text-danger hover:bg-danger/10 transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                  delete_sweep
                </span>
                Retirer du cache
              </button>
            </div>
          </div>
          {cacheFeedback && (
            <p role="status" className="text-xs text-primary">
              {cacheFeedback}
            </p>
          )}
        </section>
      )}
    </div>
  );
};
