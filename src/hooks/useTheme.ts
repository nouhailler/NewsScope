import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'newsscope_theme';
const THEME_COLORS: Record<ResolvedTheme, string> = { dark: '#0b1326', light: '#f4f2ed' };
const CYCLE: ThemePreference[] = ['system', 'light', 'dark'];

export const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'Thème : automatique (système)',
  light: 'Thème : clair',
  dark: 'Thème : sombre',
};

export const THEME_ICONS: Record<ThemePreference, string> = {
  system: 'contrast',
  light: 'light_mode',
  dark: 'dark_mode',
};

export function getStoredThemePreference(): ThemePreference {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage?.getItem(THEME_STORAGE_KEY) : null;
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // stockage indisponible
  }
  return 'system';
}

function systemPrefersLight(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
      : false;
  } catch {
    return false;
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'system') return systemPrefersLight() ? 'light' : 'dark';
  return preference;
}

export function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}

/**
 * Préférence de thème persistée (système / clair / sombre), appliquée sur <html data-theme>.
 * En mode « système », suit les changements de préférence du système d'exploitation en direct.
 */
export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(getStoredThemePreference);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(getStoredThemePreference()));

  useEffect(() => {
    const next = resolveTheme(preference);
    setResolved(next);
    applyTheme(next);

    if (preference !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      const r = resolveTheme('system');
      setResolved(r);
      applyTheme(r);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage?.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignoré
    }
  }, []);

  const cyclePreference = useCallback(() => {
    setPreferenceState((prev) => {
      const next = CYCLE[(CYCLE.indexOf(prev) + 1) % CYCLE.length];
      try {
        window.localStorage?.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignoré
      }
      return next;
    });
  }, []);

  return { preference, resolved, setPreference, cyclePreference };
}
