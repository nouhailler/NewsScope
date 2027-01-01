import type { FeedError, FeedErrorKind, SourceStatus } from '../types';

/** Erreur de récupération des articles : message court, explication et ce que l'utilisateur peut en attendre */
export class NewsError extends Error implements FeedError {
  readonly kind: FeedErrorKind;
  readonly explanation: string;
  readonly technical: string;
  readonly sources: SourceStatus[];

  constructor(init: Omit<FeedError, 'sources'> & { sources?: SourceStatus[] }) {
    super(init.message);
    this.name = 'NewsError';
    this.kind = init.kind;
    this.explanation = init.explanation;
    this.technical = init.technical;
    this.sources = init.sources ?? [];
  }
}

export function toFeedError(err: unknown): FeedError {
  if (err instanceof NewsError) return err;
  return {
    kind: 'server',
    message: 'Erreur inattendue.',
    explanation: 'Les articles n’ont pas pu être chargés.',
    technical: err instanceof Error ? err.message : String(err),
    sources: [],
  };
}

/** `missing` : le service n'existe pas à cette adresse, réessayer ne peut rien y changer. */
export function isTemporary(error: FeedError): boolean {
  return error.kind !== 'missing';
}

/** Délais avant chaque nouvel essai automatique : 30 s, 1, 2, 5 puis 10 min */
export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000, 300_000, 600_000];

/** Délai avant le prochain essai automatique après `attempts` échecs de suite ; null si c'est inutile. */
export function retryDelayMs(error: FeedError, attempts: number): number | null {
  if (!isTemporary(error)) return null;
  return RETRY_DELAYS_MS[Math.min(Math.max(attempts, 1), RETRY_DELAYS_MS.length) - 1];
}
