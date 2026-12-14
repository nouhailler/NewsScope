export type AgencyId = 'reuters' | 'bloomberg' | 'afp' | 'aie' | 'other';

export type DataProvenance = 'live' | 'demo' | 'archive' | 'cache';

export type GdeltConnectionStatus =
  | 'idle'
  | 'loading'
  | 'operational'
  | 'rate_limited'
  | 'unavailable'
  | 'network_error'
  | 'proxy_error'
  | 'empty';

export interface Dispatch {
  id: string;
  isMock: boolean;
  provenance: DataProvenance;
  agency: AgencyId;
  agencyLabel: string;
  agencyClass: string;
  isCanonical: boolean;
  isVerified: boolean;
  isThirdPartyMention?: boolean;
  thirdPartySource?: string;
  thirdPartyWarning?: string;
  timestamp: string;
  hasInvalidDate?: boolean;
  timeAgo: string;
  utcTime: string;
  fetchedAt?: string;
  cachedAt?: string;
  archivedAt?: string;
  title: string;
  kicker?: string;
  excerpt: string;
  quote?: string;
  bureauDesk?: string;
  category: string;
  thematicTags: string[];
  sha256: string;
  contentHash?: string;
  canonicalUrl: string;
  cleanedUrl: string;
  removedTrackersCount: number;
  gkgId: string;
  sourceDomain?: string;
  mediaCredit?: string;
  confidenceScore?: number;
  sentimentScore?: number;
  sentimentLabel?: string;
  mediaVelocity?: number;
  mediaImage?: string;
  mediaCaption?: string;
  mediaRawRes?: string;
  analystNote?: string;
  offlineAvailable: boolean;
  language: 'fra' | 'eng';
  packetSize?: string;
  wordCount?: number;
  marketMetric?: {
    label: string;
    value: string;
    change: string;
    isPositive: boolean;
  };
  hasSparkline?: boolean;
}

export type DataSourceMode = 'live' | 'demo';

/**
 * Périmètre des sources interrogées sur GDELT :
 * - agencies : uniquement reuters.com / bloomberg.com / afp.com (couverture GDELT faible)
 * - press    : agences + panel de presse internationale et française (par défaut)
 * - all      : tout le web indexé par GDELT (requiert un mot-clé ou un thème)
 */
export type SourceScope = 'agencies' | 'press' | 'all';

export interface LiveFetchState {
  isLoading: boolean;
  connectionStatus?: GdeltConnectionStatus;
  lastFetchTime: Date | null;
  lastSuccessfulSyncTime?: Date | null;
  lastResponseStatus: number | null;
  lastResponseTimeMs: number | null;
  lastError: string | null;
  errorCategory?:
    | 'CORS'
    | 'RATE_LIMIT'
    | 'TIMEOUT'
    | 'NOT_FOUND'
    | 'SERVER_ERROR'
    | 'NETWORK'
    | 'PROXY_ERROR'
    | 'INVALID_JSON'
    | 'QUERY_REJECTED'
    | 'EMPTY'
    | null;
  endpointUsed?: string;
  isProxy?: boolean;
  rateLimited?: boolean;
  retryAfterMs?: number | null;
  cooldownUntil: number | null; // Timestamp for rate limit
  /** Avertissements sur la requête construite (termes ignorés, repli de périmètre) */
  queryWarnings?: string[];
  /** Requête GDELT effectivement envoyée */
  lastQuery?: string;
}

export type ActiveTab = 'flux-direct' | 'favoris' | 'filtres' | 'a-propos' | 'detail';

export interface FilterState {
  agencies: {
    reuters: boolean;
    bloomberg: boolean;
    afp: boolean;
  };
  /** Optionnel pour compatibilité avec les préréglages V2 (défaut : 'press') */
  sourceScope?: SourceScope;
  excludeThirdParty: boolean;
  keyword: string;
  timeWindow: '6h' | '24h' | '3d' | '7d' | '30d' | 'manual';
  sortMode: 'recent' | 'relevance';
  startDate: string;
  endDate: string;
  language: 'FR' | 'EN' | 'ALL';
  batchLimit: number;
  activeTopics: string[];
  urlSanitization: boolean;
}

export interface SavedPreset {
  id: string;
  name: string;
  filters: FilterState;
  savedAt: string;
}
