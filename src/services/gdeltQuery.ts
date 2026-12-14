/**
 * Construction de requêtes GDELT DOC 2.0 syntaxiquement valides.
 *
 * Règles GDELT (une requête qui les enfreint renvoie un message texte au lieu de JSON) :
 * - les termes séparés par un espace sont combinés en ET implicite (le mot « AND » n'existe pas) ;
 * - les parenthèses ne sont autorisées qu'autour d'une liste de termes reliés par OR, sans imbrication ;
 * - l'exclusion s'écrit avec un tiret (-mot), pas avec « NOT » ;
 * - les mots trop courts (moins de 3 caractères, ex. « AI », « Fed ») sont refusés.
 */

import type { FilterState, SourceScope } from '../types';

export const MIN_TERM_LENGTH = 3;

/** Domaines canoniques des agences de presse suivies */
export const AGENCY_DOMAINS: Record<'reuters' | 'bloomberg' | 'afp', string> = {
  reuters: 'reuters.com',
  bloomberg: 'bloomberg.com',
  afp: 'afp.com',
};

/**
 * Presse internationale et française bien indexée par GDELT.
 * Les agences ayant une couverture GDELT faible (paywall, blocage des robots),
 * ce panel garantit un flux réel non vide.
 */
export const PRESS_SOURCES: Record<string, string> = {
  'apnews.com': 'AP NEWS',
  'bbc.com': 'BBC',
  'theguardian.com': 'THE GUARDIAN',
  'cnbc.com': 'CNBC',
  'aljazeera.com': 'AL JAZEERA',
  'dw.com': 'DW',
  'euronews.com': 'EURONEWS',
  'france24.com': 'FRANCE 24',
  'rfi.fr': 'RFI',
  'lemonde.fr': 'LE MONDE',
  'lefigaro.fr': 'LE FIGARO',
  'lesechos.fr': 'LES ECHOS',
  'latribune.fr': 'LA TRIBUNE',
  'liberation.fr': 'LIBÉRATION',
  'francetvinfo.fr': 'FRANCEINFO',
  'boursorama.com': 'BOURSORAMA',
  'politico.eu': 'POLITICO EUROPE',
  'nytimes.com': 'NEW YORK TIMES',
  'ft.com': 'FINANCIAL TIMES',
  'wsj.com': 'WALL STREET JOURNAL',
};

/**
 * Thèmes → listes de termes (≥ 3 caractères, FR + EN). Les thèmes sélectionnés sont fusionnés
 * en UNE seule liste OR, car GDELT interdit les parenthèses imbriquées.
 */
export const TOPIC_TERMS: Record<string, string[]> = {
  'Banques Centrales & Taux': [
    '"central bank"',
    '"banque centrale"',
    'ECB',
    'BCE',
    '"Federal Reserve"',
    '"interest rate"',
    '"taux directeur"',
    'Lagarde',
    'Powell',
  ],
  'Énergie & Pétrole': ['oil', 'OPEC', 'OPEP', 'crude', 'pétrole', '"natural gas"', 'LNG', 'energy', 'énergie'],
  'Tech & IA': [
    '"artificial intelligence"',
    '"intelligence artificielle"',
    'semiconductor',
    'semiconducteurs',
    'Nvidia',
    'ASML',
    'OpenAI',
    'chip',
  ],
  'Géopolitique & Défense': ['NATO', 'OTAN', 'sanctions', 'defense', 'défense', 'geopolitics', 'géopolitique', 'military'],
  'Climat & RSE': ['climate', 'climat', 'emissions', 'émissions', 'methane', 'carbon', 'carbone', 'COP'],
  'Fusions & Acquisitions': ['merger', 'acquisition', 'takeover', 'rachat', 'fusion', 'buyout'],
};

/** Conservé pour compatibilité : représentation lisible de chaque thème */
export const TOPIC_QUERY_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(TOPIC_TERMS).map(([k, terms]) => [k, `(${terms.join(' OR ')})`])
);

export interface BuiltGdeltQuery {
  query: string;
  warnings: string[];
}

const OPERATOR_TOKEN = /^-?[a-z]+:/i;

function stripOuterQuotes(s: string): string {
  return s.replace(/^"+|"+$/g, '');
}

/** Normalise un terme isolé ; renvoie null s'il est trop court pour GDELT */
function normalizeTerm(raw: string, warnings: string[]): string | null {
  let term = raw.trim();
  if (!term) return null;
  const negated = term.startsWith('-');
  if (negated) term = term.slice(1);

  if (OPERATOR_TOKEN.test(term)) return (negated ? '-' : '') + term;

  const unquoted = stripOuterQuotes(term).trim();
  if (!unquoted) return null;
  if (unquoted.replace(/[^\p{L}\p{N}]/gu, '').length < MIN_TERM_LENGTH) {
    warnings.push(`Terme « ${unquoted} » ignoré : GDELT refuse les mots de moins de ${MIN_TERM_LENGTH} caractères.`);
    return null;
  }
  const formatted = /\s/.test(unquoted) ? `"${unquoted}"` : unquoted;
  return (negated ? '-' : '') + formatted;
}

/**
 * Convertit la saisie libre de l'utilisateur en syntaxe GDELT valide.
 * Accepte : mots, "phrases exactes", OR, AND (ignoré), NOT / -mot, (groupes OR), opérateurs GDELT (domain:, theme:…).
 */
export function sanitizeKeywordQuery(input: string): BuiltGdeltQuery {
  const warnings: string[] = [];
  const text = input.replace(/[«»“”]/g, '"').trim();
  if (!text) return { query: '', warnings };

  // Tokenisation : "phrases", (groupes), mots
  const rawTokens = text.match(/-?"[^"]*"?|\([^)]*\)?|[^\s()"]+/g) ?? [];

  type Tok = { kind: 'term'; value: string } | { kind: 'or' } | { kind: 'group'; values: string[] };
  const tokens: Tok[] = [];
  let negateNext = false;

  for (const raw of rawTokens) {
    const upper = raw.toUpperCase();
    if (upper === 'AND' || upper === '&&') continue;
    if (upper === 'OR' || upper === '||') {
      tokens.push({ kind: 'or' });
      continue;
    }
    if (upper === 'NOT') {
      negateNext = true;
      continue;
    }
    if (raw.startsWith('(')) {
      const inner = raw.replace(/^\(|\)$/g, '').replace(/[()]/g, ' ');
      const parts = inner
        .split(/\s+OR\s+|\s*\|\|\s*/i)
        .map((p) => normalizeTerm(p.replace(/\bAND\b/gi, ' ').replace(/\s+/g, ' '), warnings))
        .filter((p): p is string => Boolean(p));
      if (parts.length === 1) tokens.push({ kind: 'term', value: parts[0] });
      else if (parts.length > 1) tokens.push({ kind: 'group', values: parts });
      negateNext = false;
      continue;
    }
    const term = normalizeTerm((negateNext && !raw.startsWith('-') ? '-' : '') + raw, warnings);
    negateNext = false;
    if (term) tokens.push({ kind: 'term', value: term });
  }

  // Regroupe les séquences « a OR b OR c » de premier niveau dans des parenthèses (exigé par GDELT)
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.kind === 'or') {
      i++;
      continue;
    }
    const chain: string[] = tok.kind === 'group' ? [...tok.values] : [tok.value];
    let j = i + 1;
    while (j + 1 < tokens.length && tokens[j].kind === 'or' && tokens[j + 1].kind !== 'or') {
      const next = tokens[j + 1];
      if (next.kind === 'group') chain.push(...next.values);
      else if (next.kind === 'term') chain.push(next.value);
      j += 2;
    }
    const unique = Array.from(new Set(chain));
    out.push(unique.length > 1 ? `(${unique.join(' OR ')})` : unique[0]);
    i = j;
  }

  return { query: out.join(' '), warnings };
}

function orGroup(items: string[]): string {
  const unique = Array.from(new Set(items));
  if (unique.length === 0) return '';
  return unique.length === 1 ? unique[0] : `(${unique.join(' OR ')})`;
}

export function getSelectedAgencyDomains(filters?: Partial<FilterState>): string[] {
  const domains: string[] = [];
  if (filters?.agencies?.reuters ?? true) domains.push(AGENCY_DOMAINS.reuters);
  if (filters?.agencies?.bloomberg ?? true) domains.push(AGENCY_DOMAINS.bloomberg);
  if (filters?.agencies?.afp ?? true) domains.push(AGENCY_DOMAINS.afp);
  return domains;
}

export function resolveSourceScope(filters?: Partial<FilterState>): SourceScope {
  return filters?.sourceScope ?? 'press';
}

/**
 * Construit la chaîne `query` GDELT à partir des filtres.
 */
export function buildGdeltQuery(filters?: Partial<FilterState>): BuiltGdeltQuery {
  const warnings: string[] = [];
  const parts: string[] = [];

  // 1. Contenu : mots-clés (prioritaires) ou thèmes
  let contentClause = '';
  if (filters?.keyword && filters.keyword.trim()) {
    const kw = sanitizeKeywordQuery(filters.keyword);
    warnings.push(...kw.warnings);
    contentClause = kw.query;
  }
  if (!contentClause && filters?.activeTopics && filters.activeTopics.length > 0) {
    const allTopics = Object.keys(TOPIC_TERMS);
    const selected = filters.activeTopics.filter((t) => TOPIC_TERMS[t]);
    if (selected.length > 0 && selected.length < allTopics.length) {
      contentClause = orGroup(selected.flatMap((t) => TOPIC_TERMS[t]));
    }
  }

  // 2. Périmètre des sources
  const scope = resolveSourceScope(filters);
  const agencyDomains = getSelectedAgencyDomains(filters);
  let domains: string[] = [];
  if (scope === 'agencies') {
    domains = agencyDomains.length > 0 ? agencyDomains : Object.values(AGENCY_DOMAINS);
  } else if (scope === 'press') {
    domains = [...agencyDomains, ...Object.keys(PRESS_SOURCES)];
  } else if (!contentClause) {
    // « Toutes sources » sans aucun mot-clé ni thème : GDELT exige au moins un terme de recherche,
    // on se replie sur le panel presse pour éviter une requête vide.
    domains = [...agencyDomains, ...Object.keys(PRESS_SOURCES)];
    warnings.push('« Toutes sources » nécessite un mot-clé ou un thème : repli sur le panel presse internationale.');
  }
  if (domains.length > 0) parts.push(orGroup(domains.map((d) => `domain:${d}`)));
  if (contentClause) parts.push(contentClause);

  // 3. Langue
  if (filters?.language === 'FR') parts.push('sourcelang:french');
  else if (filters?.language === 'EN') parts.push('sourcelang:english');

  return { query: parts.filter(Boolean).join(' '), warnings };
}
