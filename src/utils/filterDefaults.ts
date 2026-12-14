import type { FilterState } from '../types';

const FILTERS_KEY = 'newsscope_last_filters_v3';

function fmt(d: Date): string {
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

/**
 * Filtres par défaut : panel presse internationale, toutes langues, aucun thème imposé.
 * (La V2 combinait agences seules + français + 2 thèmes, ce qui ne renvoyait quasiment rien :
 * reuters.com / bloomberg.com / afp.com sont peu indexés par GDELT et publient surtout en anglais.)
 */
export function createDefaultFilters(now: Date = new Date()): FilterState {
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return {
    agencies: { reuters: true, bloomberg: true, afp: true },
    sourceScope: 'press',
    excludeThirdParty: false,
    keyword: '',
    timeWindow: '24h',
    sortMode: 'recent',
    startDate: fmt(yesterday),
    endDate: fmt(now),
    language: 'ALL',
    batchLimit: 50,
    activeTopics: [],
    urlSanitization: true,
  };
}

/** Restaure les derniers filtres appliqués (localStorage), sinon les valeurs par défaut */
export function loadLastFilters(): FilterState {
  const defaults = createDefaultFilters();
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaults;
    const raw = window.localStorage.getItem(FILTERS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FilterState>;
    return {
      ...defaults,
      ...parsed,
      agencies: { ...defaults.agencies, ...(parsed.agencies ?? {}) },
      activeTopics: Array.isArray(parsed.activeTopics) ? parsed.activeTopics : defaults.activeTopics,
      // Les dates manuelles ne sont pas réutilisées si la fenêtre n'est pas manuelle
      startDate: parsed.timeWindow === 'manual' && parsed.startDate ? parsed.startDate : defaults.startDate,
      endDate: parsed.timeWindow === 'manual' && parsed.endDate ? parsed.endDate : defaults.endDate,
    };
  } catch {
    return defaults;
  }
}

export function saveLastFilters(filters: FilterState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // quota / mode privé : ignoré
  }
}
