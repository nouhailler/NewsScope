/** Origine d'un article affiché : flux en direct, cache 24 h ou archive durable sur cet appareil */
export type Provenance = 'live' | 'cache' | 'archive';

export interface Dispatch {
  id: string;
  title: string;
  /** Chapô fourni par le flux RSS (peut être vide) */
  summary: string;
  url: string;
  sourceId: string;
  sourceName: string;
  site: string;
  lang: 'fr' | 'en';
  /** Date ISO de publication, ou null si le flux ne la donne pas */
  publishedAt: string | null;
  image?: string;
  provenance: Provenance;
  fetchedAt?: string;
  cachedAt?: string;
  archivedAt?: string;
}

export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
}

/**
 * - `network` : l'appareil ne joint pas le serveur ;
 * - `timeout` : le serveur n'a pas répondu à temps ;
 * - `server` : le serveur est en erreur ;
 * - `sources` : le serveur répond, mais aucune rédaction ne lui a répondu ;
 * - `missing` : le service d'actualités n'existe pas à cette adresse (déploiement à corriger).
 */
export type FeedErrorKind = 'network' | 'timeout' | 'server' | 'sources' | 'missing';

export interface FeedError {
  kind: FeedErrorKind;
  /** Phrase courte (barre d'état) */
  message: string;
  /** Ce qui se passe, en langage courant */
  explanation: string;
  /** Requête et réponse exactes, pour le dépannage */
  technical: string;
  /** État de chaque source, si le serveur l'a donné */
  sources: SourceStatus[];
}

/** Série d'échecs en cours (remise à zéro au premier succès) */
export interface FeedFailure {
  attempts: number;
  since: Date;
  lastAt: Date;
}

export interface FeedState {
  isLoading: boolean;
  /** Erreur bloquante du dernier essai ; conservée pendant l'essai suivant */
  error: FeedError | null;
  failure: FeedFailure | null;
  /** Heure du prochain essai automatique, s'il y en a un */
  nextRetryAt: Date | null;
  /** État de chaque source lors de la dernière actualisation */
  sources: SourceStatus[];
  lastSyncTime: Date | null;
}

export type ActiveTab = 'flux-direct' | 'favoris' | 'sources' | 'a-propos' | 'detail';

export interface FilterState {
  /** Identifiants des sources masquées (vide = toutes affichées) */
  hiddenSources: string[];
  language: 'ALL' | 'fr' | 'en';
}
