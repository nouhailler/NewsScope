/**
 * Couleur de pastille par source. Calculée au rendu (jamais stockée), pour suivre le thème courant.
 */
const DOTS = [
  'bg-primary-container',
  'bg-secondary-container',
  'bg-tertiary-container',
  'bg-success',
  'bg-warning',
  'bg-outline',
];

export function sourceDotClass(sourceId: string): string {
  let h = 0;
  for (let i = 0; i < sourceId.length; i++) h = (h * 31 + sourceId.charCodeAt(i)) >>> 0;
  return DOTS[h % DOTS.length];
}

export interface SourceChip {
  key: string;
  label: string;
  dotClass: string;
  count: number;
}

/** Puces de filtre construites à partir des articles présents, les plus fournies d'abord */
export function buildSourceChips(items: { sourceId: string; sourceName: string }[]): SourceChip[] {
  const map = new Map<string, SourceChip>();
  for (const d of items) {
    const entry = map.get(d.sourceId);
    if (entry) entry.count += 1;
    else map.set(d.sourceId, { key: d.sourceId, label: d.sourceName, dotClass: sourceDotClass(d.sourceId), count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
}
