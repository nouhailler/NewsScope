import React from 'react';
import { ActiveTab, DataSourceMode, LiveFetchState } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { THEME_ICONS, THEME_LABELS, useTheme } from '../hooks/useTheme';

interface HeaderProps {
  onTabChange: (tab: ActiveTab) => void;
  isOffline: boolean;
  onToggleOffline: () => void;
  onOpenDiagnostic: () => void;
  dataMode: DataSourceMode;
  liveState: LiveFetchState;
}

/** État résumé en un mot, affiché dans la pastille de l'en-tête */
function getStatus(
  isOffline: boolean,
  dataMode: DataSourceMode,
  liveState: LiveFetchState
): { label: string; detail: string; dot: string; text: string } {
  if (isOffline) {
    return { label: 'Hors-ligne', detail: 'Archives et cache local uniquement', dot: 'bg-warning', text: 'text-warning' };
  }
  if (dataMode === 'demo') {
    return { label: 'Démo', detail: 'Jeu de démonstration fictif', dot: 'bg-warning', text: 'text-warning' };
  }
  if (liveState.isLoading || liveState.connectionStatus === 'loading') {
    return { label: 'Synchro…', detail: 'Interrogation de GDELT DOC 2.0', dot: 'bg-primary-container animate-pulse', text: 'text-primary' };
  }
  if (liveState.rateLimited || liveState.connectionStatus === 'rate_limited') {
    return { label: 'Limité', detail: liveState.lastError || 'Limite de débit GDELT (429)', dot: 'bg-warning', text: 'text-warning' };
  }
  if (
    liveState.lastError ||
    liveState.connectionStatus === 'proxy_error' ||
    liveState.connectionStatus === 'network_error' ||
    liveState.connectionStatus === 'unavailable'
  ) {
    return { label: 'Erreur', detail: liveState.lastError || 'Connecteur GDELT en erreur', dot: 'bg-danger', text: 'text-danger' };
  }
  return { label: 'Direct', detail: 'Flux GDELT DOC 2.0 opérationnel', dot: 'bg-success', text: 'text-success' };
}

export const Header: React.FC<HeaderProps> = ({
  onTabChange,
  isOffline,
  onToggleOffline,
  onOpenDiagnostic,
  dataMode,
  liveState,
}) => {
  const { preference, cyclePreference } = useTheme();
  const status = getStatus(isOffline, dataMode, liveState);
  const iconButton =
    'w-9 h-9 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors';

  return (
    <header className="fixed top-0 inset-x-0 z-40 pt-safe bg-surface/85 backdrop-blur-xl border-b border-surface-container-high">
      <div className="h-14 px-3 sm:px-6 max-w-7xl mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onTabChange('flux-direct')}
          aria-label="NewsScope — retour au flux"
          className="flex items-center gap-2 rounded-lg -ml-1 px-1 py-1"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-on-surface text-surface flex items-center justify-center font-display text-lg font-bold leading-none"
          >
            N
          </span>
          <span className="font-display text-xl font-semibold tracking-tight text-on-surface">NewsScope</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenDiagnostic}
            title={`${status.detail} — ouvrir le diagnostic réseau`}
            aria-label={`État : ${status.label}. Ouvrir le diagnostic réseau`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 mr-1 rounded-full border border-surface-container-high bg-surface-container-low font-sans text-xs font-medium hover:bg-surface-container-high transition-colors"
          >
            <span aria-hidden="true" className={`w-2 h-2 rounded-full ${status.dot}`} />
            <span className={status.text}>{status.label}</span>
          </button>

          <PWAInstallButton className="hidden md:flex mr-1" />

          <button
            type="button"
            onClick={cyclePreference}
            aria-label={`Thème : ${THEME_LABELS[preference]} (changer)`}
            title={`Thème : ${THEME_LABELS[preference]}`}
            className={iconButton}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              {THEME_ICONS[preference]}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleOffline}
            aria-label="Basculer le mode hors-ligne"
            aria-pressed={isOffline}
            title={isOffline ? 'Repasser en ligne' : 'Passer en mode hors-ligne (aucune requête réseau)'}
            className={
              isOffline
                ? 'w-9 h-9 flex items-center justify-center rounded-lg bg-warning/15 text-warning transition-colors'
                : iconButton
            }
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              {isOffline ? 'cloud_off' : 'cloud_done'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
