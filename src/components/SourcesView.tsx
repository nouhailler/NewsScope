import React from 'react';
import { FilterState, SourceStatus } from '../types';
import { FEEDS } from '../../shared/feeds';
import { sourceDotClass } from '../utils/sourceStyle';
import { Section, Segmented, Switch } from './ui';

interface SourcesViewProps {
  filters: FilterState;
  onChange: (filters: FilterState) => void;
  /** État de chaque source lors de la dernière actualisation */
  statuses: SourceStatus[];
}

/** Choix des sources affichées et de la langue ; s'applique immédiatement, sans nouvelle requête */
export const SourcesView: React.FC<SourcesViewProps> = ({ filters, onChange, statuses }) => {
  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const hidden = new Set(filters.hiddenSources);

  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...filters, hiddenSources: [...next] });
  };

  const groups: { lang: 'fr' | 'en'; title: string }[] = [
    { lang: 'fr', title: 'Presse française' },
    { lang: 'en', title: 'Presse internationale (anglais)' },
  ];

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-6 gap-4 pb-28 pt-1">
      <header>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-on-surface">Sources</h1>
        <p className="font-sans text-sm text-on-surface-variant">
          Flux RSS publics des rédactions. Vos choix s’appliquent tout de suite et sont mémorisés sur cet appareil.
        </p>
      </header>

      <Section title="Langue">
        <Segmented
          label="Langue des articles"
          role="radiogroup"
          fill
          value={filters.language}
          onChange={(language) => onChange({ ...filters, language })}
          options={[
            { id: 'ALL', label: 'Toutes' },
            { id: 'fr', label: 'Français' },
            { id: 'en', label: 'Anglais' },
          ]}
        />
      </Section>

      {groups.map((g) => (
        <Section key={g.lang} title={g.title}>
          <ul className="flex flex-col divide-y divide-surface-container-high">
            {FEEDS.filter((f) => f.lang === g.lang).map((f) => {
              const st = statusById.get(f.id);
              return (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-sans text-sm font-medium text-on-surface">
                      <span aria-hidden="true" className={`w-2 h-2 rounded-full ${sourceDotClass(f.id)}`} />
                      {f.name}
                    </p>
                    <p className={`font-sans text-xs ${st && !st.ok ? 'text-warning' : 'text-on-surface-variant'}`}>
                      {f.site}
                      {st ? (st.ok ? ` · ${st.count} article(s)` : ` · indisponible (${st.error ?? 'erreur'})`) : ''}
                    </p>
                  </div>
                  <Switch checked={!hidden.has(f.id)} onChange={() => toggle(f.id)} label={`Afficher ${f.name}`} />
                </li>
              );
            })}
          </ul>
        </Section>
      ))}

      <p className="font-sans text-xs text-outline">
        Reuters, Bloomberg et l’AFP ne proposent pas de flux public gratuit ; leurs dépêches sont souvent reprises par
        ces rédactions.
      </p>
    </div>
  );
};
