import type { Dispatch } from '../types';

export type SourceKind = 'agency' | 'press' | 'third-party' | 'demo';

export interface SourceInfo {
  /** Clé de regroupement pour les puces de filtre */
  key: string;
  label: string;
  kind: SourceKind;
  /** Pastille de couleur de la source */
  dotClass: string;
  /** Couleur du libellé de la source */
  textClass: string;
  /** Domaine affiché en pied de carte */
  domain: string;
}

const AGENCY_STYLE: Record<string, { dot: string; text: string; domain: string }> = {
  reuters: { dot: 'bg-secondary-container', text: 'text-secondary', domain: 'reuters.com' },
  bloomberg: { dot: 'bg-tertiary-container', text: 'text-tertiary', domain: 'bloomberg.com' },
  afp: { dot: 'bg-primary-container', text: 'text-primary', domain: 'afp.com' },
  aie: { dot: 'bg-success', text: 'text-success', domain: 'iea.org' },
};

/**
 * Style d'affichage d'une source, calculé au rendu (et non stocké dans IndexedDB),
 * afin que les dépêches mises en cache suivent toujours le thème courant.
 */
export function getSourceInfo(d: Dispatch): SourceInfo {
  const agencyStyle = AGENCY_STYLE[d.agency];
  const domain =
    d.sourceDomain || d.thirdPartySource || agencyStyle?.domain || 'domaine inconnu';

  if (agencyStyle) {
    return {
      key: d.agency,
      label: d.agencyLabel,
      kind: d.isMock ? 'demo' : 'agency',
      dotClass: agencyStyle.dot,
      textClass: agencyStyle.text,
      domain,
    };
  }
  if (d.isThirdPartyMention) {
    return {
      key: 'third-party',
      label: d.agencyLabel,
      kind: 'third-party',
      dotClass: 'bg-warning',
      textClass: 'text-on-surface',
      domain,
    };
  }
  return {
    key: `press:${d.agencyLabel}`,
    label: d.agencyLabel,
    kind: d.isMock ? 'demo' : 'press',
    dotClass: 'bg-outline',
    textClass: 'text-on-surface',
    domain,
  };
}

// Mots courts à capitaliser normalement (les autres mots de ≤ 4 lettres sont des sigles : AP, BBC, DW, RFI…)
const SMALL_WORDS = new Set(['LE', 'LA', 'LES', 'DE', 'DU', 'DES', 'THE', 'AL', 'NEW', 'NEWS', 'ET']);

/** Capitalisation éditoriale d'un libellé en capitales : « LE MONDE » → « Le Monde », « AP NEWS » → « AP News » */
export function toDisplayName(label: string): string {
  return label
    .split(/(\s+)/)
    .map((word) => {
      if (!/\p{L}/u.test(word)) return word;
      const upper = word.toUpperCase();
      if (word !== upper) return word; // déjà en casse mixte
      if (word.length <= 4 && !SMALL_WORDS.has(upper)) return word; // sigle
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join('');
}

/** Libellé lisible d'une source pour les puces de filtre */
export function chipLabelFor(info: SourceInfo): string {
  if (info.key === 'third-party') return 'Autres sources';
  return toDisplayName(info.label);
}

/** GDELT artlist ne fournit pas de résumé : l'extrait généré par le normaliseur est un texte type sans valeur éditoriale. */
export function hasEditorialExcerpt(text: string | undefined): text is string {
  return Boolean(text && text.trim() && !text.startsWith('Dépêche indexée par GDELT'));
}
