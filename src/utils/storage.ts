/** Préférences légères conservées dans localStorage */

const OFFLINE_KEY = 'newsscope_offline_mode';
const AUTO_REFRESH_KEY = 'newsscope_auto_refresh';

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // mode privé / quota : ignoré
  }
}

export const getOfflineMode = (): boolean => read(OFFLINE_KEY) === 'true';
export const setOfflineMode = (v: boolean): void => write(OFFLINE_KEY, String(v));
export const getAutoRefresh = (): boolean => read(AUTO_REFRESH_KEY) === 'true';
export const setAutoRefresh = (v: boolean): void => write(AUTO_REFRESH_KEY, String(v));
