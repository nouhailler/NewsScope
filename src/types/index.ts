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

export interface FeedState {
  isLoading: boolean;
  /** Erreur bloquante (aucune source n'a répondu) */
  error: string | null;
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
