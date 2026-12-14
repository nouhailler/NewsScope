import React from 'react';
import { ActiveTab } from '../types';

interface BottomNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  favoritesCount: number;
}

const TABS: { id: ActiveTab; label: string; icon: string }[] = [
  { id: 'flux-direct', label: 'Flux', icon: 'newspaper' },
  { id: 'favoris', label: 'Favoris', icon: 'bookmark' },
  { id: 'sources', label: 'Sources', icon: 'rss_feed' },
  { id: 'a-propos', label: 'À propos', icon: 'info' },
];

/**
 * Navigation principale unique :
 * - mobile/tablette : barre fixe en bas de l'écran ;
 * - grand écran (lg) : onglets centrés dans l'en-tête.
 */
export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onTabChange, favoritesCount }) => (
  <nav
    aria-label="Navigation principale"
    className="fixed z-50 bottom-0 inset-x-0 pb-safe bg-surface/90 backdrop-blur-xl border-t border-surface-container-high lg:bottom-auto lg:top-[env(safe-area-inset-top,0px)] lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 lg:pb-0 lg:bg-transparent lg:backdrop-blur-none lg:border-0"
  >
    <div className="flex justify-around items-center h-16 max-w-lg mx-auto px-2 lg:h-14 lg:gap-1 lg:px-0">
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id || (tab.id === 'flux-direct' && activeTab === 'detail');
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative flex flex-col lg:flex-row items-center justify-center gap-0.5 lg:gap-1.5 min-w-[64px] min-h-[48px] lg:min-h-0 lg:h-9 px-2 lg:px-3 rounded-lg font-sans transition-colors ${
              isActive
                ? 'text-on-surface lg:bg-surface-container-high'
                : 'text-on-surface-variant hover:text-on-surface lg:hover:bg-surface-container'
            }`}
          >
            <span className="relative flex items-center justify-center">
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[22px] lg:text-[18px]"
                style={{ fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0" }}
              >
                {tab.icon}
              </span>
              {tab.id === 'favoris' && favoritesCount > 0 && (
                <span className="absolute -top-1 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-secondary-container text-white font-sans text-[10px] font-bold leading-4 text-center lg:hidden">
                  {favoritesCount}
                </span>
              )}
            </span>
            <span className="text-[11px] lg:text-sm font-medium">{tab.label}</span>
            {tab.id === 'favoris' && favoritesCount > 0 && (
              <span className="hidden lg:inline text-xs tabular-nums text-on-surface-variant">{favoritesCount}</span>
            )}
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-primary-container lg:hidden"
              />
            )}
          </button>
        );
      })}
    </div>
  </nav>
);
