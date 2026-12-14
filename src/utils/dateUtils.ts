/**
 * NewsScope Wire — Utilitaire d'Analyse de Fraîcheur & Formatage Date / Heure
 * 
 * Permet d'identifier immédiatement si une dépêche est ultra-fraîche (< 1h),
 * récente (< 6h), publiée aujourd'hui, hier, ou s'il s'agit d'une archive / donnée de test.
 */

export interface FreshnessInfo {
  date: Date;
  dayLabel: string;
  timeLabel: string;
  fullDateTimeLabel: string;
  relativeLabel: string;
  freshnessCategory: 'breaking' | 'fresh' | 'today' | 'yesterday' | 'older' | 'test-data';
  freshnessBadgeLabel: string;
  badgeContainerClass: string;
  badgeDotClass: string;
  isFresh: boolean;
  hoursAgo: number;
}

const FRENCH_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const FRENCH_MONTHS = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'
];

export function getFreshnessInfo(
  timestampStr?: string,
  now: Date = new Date(),
  isMock: boolean = false
): FreshnessInfo {
  if (!timestampStr || typeof timestampStr !== 'string' || timestampStr.trim() === '') {
    return {
      date: new Date(0),
      dayLabel: 'Date non fournie',
      timeLabel: '--:--:-- UTC',
      fullDateTimeLabel: 'Date et heure non fournies par la source',
      relativeLabel: 'Non disponible',
      freshnessCategory: 'older',
      freshnessBadgeLabel: 'DATE INDISPONIBLE',
      badgeContainerClass: 'bg-surface-container-low text-outline border border-surface-container-high',
      badgeDotClass: 'bg-outline',
      isFresh: false,
      hoursAgo: 99999,
    };
  }

  let date: Date;
  try {
    date = new Date(timestampStr);
    if (isNaN(date.getTime()) || date.getTime() === 0) {
      return {
        date: new Date(0),
        dayLabel: 'Date invalide',
        timeLabel: '--:--:-- UTC',
        fullDateTimeLabel: 'Format de date invalide',
        relativeLabel: 'Non disponible',
        freshnessCategory: 'older',
        freshnessBadgeLabel: 'DATE INVALIDE',
        badgeContainerClass: 'bg-danger/15 text-danger border border-danger/30',
        badgeDotClass: 'bg-danger',
        isFresh: false,
        hoursAgo: 99999,
      };
    }
  } catch {
    return {
      date: new Date(0),
      dayLabel: 'Date invalide',
      timeLabel: '--:--:-- UTC',
      fullDateTimeLabel: 'Format de date invalide',
      relativeLabel: 'Non disponible',
      freshnessCategory: 'older',
      freshnessBadgeLabel: 'DATE INVALIDE',
      badgeContainerClass: 'bg-danger/15 text-danger border border-danger/30',
      badgeDotClass: 'bg-danger',
      isFresh: false,
      hoursAgo: 99999,
    };
  }

  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  const hoursStr = String(date.getUTCHours()).padStart(2, '0');
  const minsStr = String(date.getUTCMinutes()).padStart(2, '0');
  const secsStr = String(date.getUTCSeconds()).padStart(2, '0');
  const timeLabel = `${hoursStr}:${minsStr}:${secsStr} UTC`;

  const isSameDay =
    now.getUTCFullYear() === date.getUTCFullYear() &&
    now.getUTCMonth() === date.getUTCMonth() &&
    now.getUTCDate() === date.getUTCDate();

  const isYesterday =
    now.getUTCFullYear() === date.getUTCFullYear() &&
    now.getUTCMonth() === date.getUTCMonth() &&
    now.getUTCDate() - date.getUTCDate() === 1;

  let dayLabel: string;
  if (isSameDay) {
    dayLabel = "Aujourd'hui";
  } else if (isYesterday) {
    dayLabel = 'Hier';
  } else {
    const dayName = FRENCH_DAYS[date.getUTCDay()];
    const dayNum = date.getUTCDate();
    const monthName = FRENCH_MONTHS[date.getUTCMonth()];
    const year = date.getUTCFullYear();
    dayLabel = `${dayName} ${dayNum} ${monthName} ${year}`;
  }

  // Relative label
  let relativeLabel: string;
  if (diffMins < 1) {
    relativeLabel = 'À l’instant';
  } else if (diffMins < 60) {
    relativeLabel = `Il y a ${diffMins} min`;
  } else if (diffHours < 24) {
    relativeLabel = `Il y a ${diffHours} h`;
  } else if (diffDays < 30) {
    relativeLabel = `Il y a ${diffDays} j`;
  } else {
    const monthsAgo = Math.floor(diffDays / 30);
    relativeLabel = `Il y a ${monthsAgo} mois`;
  }

  const fullDateTimeLabel = `${dayLabel} • ${timeLabel}`;

  // Categorize freshness
  if (isMock || diffDays > 30) {
    return {
      date,
      dayLabel,
      timeLabel,
      fullDateTimeLabel,
      relativeLabel,
      freshnessCategory: 'test-data',
      freshnessBadgeLabel: isMock ? 'DONNÉE DE DÉMO (SYNTHÉTIQUE)' : 'ARCHIVE ANCIENNE',
      badgeContainerClass: 'bg-warning/15 text-warning border border-warning/30',
      badgeDotClass: 'bg-warning',
      isFresh: false,
      hoursAgo: Math.max(0, diffHours),
    };
  }

  if (diffMins >= 0 && diffMins < 60) {
    return {
      date,
      dayLabel,
      timeLabel,
      fullDateTimeLabel,
      relativeLabel,
      freshnessCategory: 'breaking',
      freshnessBadgeLabel: '⚡ ULTRA-FRAIS (< 1H)',
      badgeContainerClass: 'bg-success/20 text-success border border-success/40 font-bold',
      badgeDotClass: 'bg-success animate-ping',
      isFresh: true,
      hoursAgo: 0,
    };
  }

  if (diffHours >= 1 && diffHours < 6) {
    return {
      date,
      dayLabel,
      timeLabel,
      fullDateTimeLabel,
      relativeLabel,
      freshnessCategory: 'fresh',
      freshnessBadgeLabel: `🟢 RÉCENT (${relativeLabel})`,
      badgeContainerClass: 'bg-success/15 text-success border border-success/30',
      badgeDotClass: 'bg-success',
      isFresh: true,
      hoursAgo: diffHours,
    };
  }

  if (isSameDay || diffHours < 24) {
    return {
      date,
      dayLabel,
      timeLabel,
      fullDateTimeLabel,
      relativeLabel,
      freshnessCategory: 'today',
      freshnessBadgeLabel: `AUJOURD'HUI • ${timeLabel}`,
      badgeContainerClass: 'bg-on-primary-container/40 text-primary border border-primary-container/40',
      badgeDotClass: 'bg-primary-container',
      isFresh: true,
      hoursAgo: diffHours,
    };
  }

  if (isYesterday || diffHours < 48) {
    return {
      date,
      dayLabel,
      timeLabel,
      fullDateTimeLabel,
      relativeLabel,
      freshnessCategory: 'yesterday',
      freshnessBadgeLabel: 'HIER',
      badgeContainerClass: 'bg-surface-container-high text-on-surface border border-outline-variant',
      badgeDotClass: 'bg-on-surface-variant',
      isFresh: false,
      hoursAgo: diffHours,
    };
  }

  return {
    date,
    dayLabel,
    timeLabel,
    fullDateTimeLabel,
    relativeLabel,
    freshnessCategory: 'older',
    freshnessBadgeLabel: `ARCHIVE (${relativeLabel})`,
    badgeContainerClass: 'bg-surface-container-low text-outline border border-surface-container-high',
    badgeDotClass: 'bg-outline',
    isFresh: false,
    hoursAgo: diffHours,
  };
}
