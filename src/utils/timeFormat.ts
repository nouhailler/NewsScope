/**
 * Formatage d'heure orienté lecture (heure locale de l'utilisateur), utilisé par les cartes et le détail.
 * Les libellés UTC « techniques » restent fournis par dateUtils.getFreshnessInfo.
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function parseTimestamp(timestamp?: string): Date | null {
  if (!timestamp) return null;
  const ms = Date.parse(timestamp);
  if (Number.isNaN(ms) || ms <= 0) return null;
  return new Date(ms);
}

/** « à l'instant », « il y a 12 min », « il y a 3 h », « hier », « il y a 4 j », « 12 nov. » */
export function formatRelativeShort(date: Date | null, now: Date = new Date()): string {
  if (!date) return 'date inconnue';
  const diff = now.getTime() - date.getTime();
  if (diff < MINUTE) return 'à l’instant';
  if (diff < HOUR) return `il y a ${Math.floor(diff / MINUTE)} min`;
  if (diff < DAY) return `il y a ${Math.floor(diff / HOUR)} h`;
  const dayGap = calendarDayGap(date, now);
  if (dayGap === 1) return 'hier';
  if (dayGap < 7) return `il y a ${dayGap} j`;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
}

/** Heure locale « 10:48 » */
export function formatLocalTime(date: Date | null): string {
  if (!date) return '--:--';
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date);
}

/** Date et heure locales complètes, pour les infobulles : « samedi 14 décembre 2026 à 10:48 » */
export function formatLocalDateTime(date: Date | null): string {
  if (!date) return 'Date non fournie par la source';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short' }).format(date);
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Nombre de jours calendaires (heure locale) entre deux dates ; robuste aux changements de mois */
export function calendarDayGap(date: Date, now: Date = new Date()): number {
  return Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / DAY);
}

export interface DayGroup {
  key: string;
  label: string;
}

/** Regroupement par jour local : « Aujourd’hui », « Hier », « Jeudi 12 décembre » */
export function getDayGroup(date: Date | null, now: Date = new Date()): DayGroup {
  if (!date) return { key: 'unknown', label: 'Date inconnue' };
  const gap = calendarDayGap(date, now);
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  if (gap <= 0) return { key, label: 'Aujourd’hui' };
  if (gap === 1) return { key, label: 'Hier' };
  const label = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
  return { key, label: label.charAt(0).toUpperCase() + label.slice(1) };
}

/** Dépêche publiée il y a moins d'une heure */
export function isBreaking(date: Date | null, now: Date = new Date()): boolean {
  if (!date) return false;
  const diff = now.getTime() - date.getTime();
  return diff >= 0 && diff < HOUR;
}
