import type { FilterState } from '../types';

const FILTERS_KEY = 'newsscope_filters_v4';

export function createDefaultFilters(): FilterState {
  return { hiddenSources: [], language: 'ALL' };
}

/** Restaure les réglages de sources (localStorage), sinon les valeurs par défaut */
export function loadLastFilters(): FilterState {
  const defaults = createDefaultFilters();
  try {
    const raw = globalThis.localStorage?.getItem(FILTERS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FilterState>;
    return {
      hiddenSources: Array.isArray(parsed.hiddenSources)
        ? parsed.hiddenSources.filter((s): s is string => typeof s === 'string')
        : [],
      language: parsed.language === 'fr' || parsed.language === 'en' ? parsed.language : 'ALL',
    };
  } catch {
    return defaults;
  }
}

export function saveLastFilters(filters: FilterState): void {
  try {
    globalThis.localStorage?.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // quota / mode privé : ignoré
  }
}

/** Applique les réglages de sources et de langue */
export function applySourceFilters<T extends { sourceId: string; lang: string }>(items: T[], f: FilterState): T[] {
  const hidden = new Set(f.hiddenSources);
  return items.filter((d) => !hidden.has(d.sourceId) && (f.language === 'ALL' || d.lang === f.language));
}
