import React, { useEffect, useMemo, useState } from 'react';
import { Dispatch, FilterState, SavedPreset, SourceScope } from '../types';
import { buildGdeltQueryUrl, buildGdeltQuery, PRESS_SOURCES } from '../services/gdeltService';
import { createDefaultFilters } from '../utils/filterDefaults';
import { FieldLabel, Section, Segmented, Switch } from './ui';

const SCOPE_OPTIONS: { id: SourceScope; label: string; hint: string }[] = [
  {
    id: 'press',
    label: 'Agences + presse',
    hint: `Agences cochées + ${Object.keys(PRESS_SOURCES).length} titres internationaux et français bien indexés par GDELT (recommandé).`,
  },
  {
    id: 'agencies',
    label: 'Agences seules',
    hint: 'reuters.com, bloomberg.com, afp.com uniquement : GDELT en indexe très peu (paywall / blocage des robots), le flux est souvent vide.',
  },
  {
    id: 'all',
    label: 'Toutes sources',
    hint: 'Tout le web d’actualité indexé par GDELT (≈ 65 langues). Nécessite un mot-clé ou un thème.',
  },
];

interface FiltresViewProps {
  filters: FilterState;
  activeDispatches?: Dispatch[];
  presets?: SavedPreset[];
  onUpdateFilters: (filters: FilterState) => void;
  onSavePreset?: (name: string, filters: FilterState) => Promise<SavedPreset>;
  onDeletePreset?: (id: string) => Promise<void>;
  onApply: (filters?: FilterState) => void;
}

export const FiltresView: React.FC<FiltresViewProps> = ({
  filters,
  activeDispatches = [],
  presets = [],
  onUpdateFilters,
  onSavePreset,
  onDeletePreset,
  onApply,
}) => {
  const [localFilters, setLocalFilters] = useState<FilterState>(filters);
  const [copiedQuery, setCopiedQuery] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savedPresetMsg, setSavedPresetMsg] = useState<string | null>(null);
  // Filtres en vigueur à l'ouverture de l'écran : sert à signaler les modifications non appliquées
  const [appliedSnapshot] = useState(() => JSON.stringify(filters));

  useEffect(() => {
    setLocalFilters(filters);
  }, [filters]);

  const topicsList = [
    { id: 'central_banks', label: 'Banques Centrales & Taux', icon: 'account_balance' },
    { id: 'energy', label: 'Énergie & Pétrole', icon: 'local_gas_station' },
    { id: 'tech_ai', label: 'Tech & IA', icon: 'memory' },
    { id: 'geopolitics', label: 'Géopolitique & Défense', icon: 'military_tech' },
    { id: 'climate', label: 'Climat & RSE', icon: 'eco' },
    { id: 'ma', label: 'Fusions & Acquisitions', icon: 'handshake' },
  ];

  const updateBoth = (updated: FilterState) => {
    setLocalFilters(updated);
    onUpdateFilters(updated);
  };

  const handleToggleAgency = (agency: 'reuters' | 'bloomberg' | 'afp') => {
    updateBoth({
      ...localFilters,
      agencies: {
        ...localFilters.agencies,
        [agency]: !localFilters.agencies[agency],
      },
    });
  };

  const handleToggleTopic = (topicLabel: string) => {
    const active = localFilters.activeTopics.includes(topicLabel)
      ? localFilters.activeTopics.filter((t) => t !== topicLabel)
      : [...localFilters.activeTopics, topicLabel];
    updateBoth({ ...localFilters, activeTopics: active });
  };

  const handleAddOperator = (op: string) => {
    updateBoth({
      ...localFilters,
      keyword: localFilters.keyword ? `${localFilters.keyword} ${op} ` : `${op} `,
    });
  };

  const handleReset = () => {
    updateBoth(createDefaultFilters());
  };

  // Real query payload built directly by the GDELT service query builder
  const gdeltQueryUrl = useMemo(() => buildGdeltQueryUrl(localFilters, true), [localFilters]);
  const queryWarnings = useMemo(() => buildGdeltQuery(localFilters).warnings, [localFilters]);
  const currentScope: SourceScope = localFilters.sourceScope ?? 'press';
  const gdeltQueryPreview = useMemo(() => {
    try {
      const idx = gdeltQueryUrl.indexOf('?');
      if (idx === -1) return gdeltQueryUrl;
      const params = new URLSearchParams(gdeltQueryUrl.slice(idx + 1));
      return Array.from(params.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join(' & ');
    } catch {
      return gdeltQueryUrl;
    }
  }, [gdeltQueryUrl]);

  // Real count of currently loaded dispatches matching local filters
  const localMatchingCount = useMemo(() => {
    return activeDispatches.filter((d) => {
      if (localFilters.excludeThirdParty && !d.isCanonical) return false;
      if (d.agency === 'reuters' && !localFilters.agencies.reuters) return false;
      if (d.agency === 'bloomberg' && !localFilters.agencies.bloomberg) return false;
      if (d.agency === 'afp' && !localFilters.agencies.afp) return false;
      if (localFilters.language === 'FR' && d.language !== 'fra') return false;
      if (localFilters.language === 'EN' && d.language !== 'eng') return false;
      if (localFilters.keyword.trim()) {
        const q = localFilters.keyword.trim().toLowerCase();
        if (
          !d.title.toLowerCase().includes(q) &&
          !d.excerpt.toLowerCase().includes(q) &&
          !d.thematicTags.some((t) => t.toLowerCase().includes(q))
        ) {
          return false;
        }
      }
      return true;
    }).length;
  }, [activeDispatches, localFilters]);

  const handleCopyQuery = () => {
    navigator.clipboard?.writeText(gdeltQueryUrl);
    setCopiedQuery(true);
    setTimeout(() => setCopiedQuery(false), 2000);
  };

  const handleSaveCurrentPreset = async () => {
    if (!onSavePreset) return;
    const saved = await onSavePreset(presetName, localFilters);
    setPresetName('');
    setSavedPresetMsg(`Préréglage « ${saved.name} » enregistré dans IndexedDB ✓`);
    setTimeout(() => setSavedPresetMsg(null), 3000);
  };

  const activeAgencyCount = Object.values(localFilters.agencies).filter(Boolean).length;
  const isDirty = JSON.stringify(localFilters) !== appliedSnapshot;

  const AGENCIES: { id: 'reuters' | 'bloomberg' | 'afp'; domain: string; desc: string; dot: string; note?: string }[] = [
    { id: 'reuters', domain: 'reuters.com', desc: 'International, géopolitique, finance', dot: 'bg-secondary-container' },
    { id: 'bloomberg', domain: 'bloomberg.com', desc: 'Marchés, macroéconomie, devises', dot: 'bg-tertiary-container' },
    { id: 'afp', domain: 'afp.com', desc: 'Dépêches publiques', dot: 'bg-primary-container', note: 'Volume variable' },
  ];

  const TIME_OPTIONS = [
    { id: '6h', label: '6 h' },
    { id: '24h', label: '24 h' },
    { id: '3d', label: '3 j' },
    { id: '7d', label: '7 j' },
    { id: '30d', label: '30 j' },
    { id: 'manual', label: 'Dates' },
  ] as const;

  const inputClass =
    'w-full h-11 px-3 rounded-lg bg-surface-container-lowest border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors';

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-6 gap-4 pb-44 lg:pb-28 pt-1">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-on-surface">Filtres</h1>
          <p className="font-sans text-sm text-on-surface-variant">
            Rien n’est envoyé à GDELT avant « Appliquer ».
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          title="Revenir aux réglages recommandés"
          className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg font-sans text-sm font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            restart_alt
          </span>
          Rétablir
        </button>
      </header>

      {/* 1. Recherche */}
      <Section title="Recherche" description="Mots-clés libres ou thèmes prédéfinis (les thèmes servent si aucun mot-clé n’est saisi).">
        <div className="flex flex-col gap-2">
          <label className="relative flex items-center">
            <span className="sr-only">Mots-clés</span>
            <span aria-hidden="true" className="material-symbols-outlined absolute left-3 text-[20px] text-outline">
              search
            </span>
            <input
              type="text"
              value={localFilters.keyword}
              onChange={(e) => updateBoth({ ...localFilters, keyword: e.target.value })}
              placeholder="ex: inflation, semi-conducteurs, taux BCE..."
              className={`${inputClass} pl-10 pr-10`}
            />
            {localFilters.keyword && (
              <button
                type="button"
                onClick={() => updateBoth({ ...localFilters, keyword: '' })}
                aria-label="Effacer les mots-clés"
                className="absolute right-1.5 w-8 h-8 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-sans text-xs text-on-surface-variant mr-1">Opérateurs</span>
            {['OR', 'NOT', '"Expression exacte"'].map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => handleAddOperator(op)}
                title={`Insérer ${op}`}
                className="h-7 px-2 rounded-md border border-surface-container-high bg-surface-container font-mono text-xs text-on-surface hover:bg-surface-container-high transition-colors"
              >
                {op}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel hint={localFilters.activeTopics.length ? `${localFilters.activeTopics.length} actif(s)` : undefined}>
            Thèmes
          </FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {topicsList.map((t) => {
              const isActive = localFilters.activeTopics.includes(t.label);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleToggleTopic(t.label)}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border font-sans text-sm transition-colors ${
                    isActive
                      ? 'bg-on-surface text-surface border-on-surface'
                      : 'bg-surface-container-low border-surface-container-high text-on-surface-variant hover:text-on-surface hover:border-outline-variant'
                  }`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
                    {isActive ? 'check' : t.icon}
                  </span>
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      {/* 2. Sources */}
      <Section title="Sources" description={SCOPE_OPTIONS.find((o) => o.id === currentScope)?.hint}>
        <Segmented
          label="Périmètre des sources"
          role="radiogroup"
          fill
          value={currentScope}
          onChange={(v) => updateBoth({ ...localFilters, sourceScope: v })}
          options={SCOPE_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
        />

        <div className="flex flex-col gap-2">
          <FieldLabel hint={`${activeAgencyCount} / 3`}>Agences</FieldLabel>
          <div className="flex flex-col divide-y divide-surface-container-high rounded-xl border border-surface-container-high overflow-hidden">
            {AGENCIES.map((a) => (
              <label
                key={a.id}
                className="flex items-center gap-3 px-3 py-2.5 bg-surface-container-lowest/40 hover:bg-surface-container cursor-pointer select-none transition-colors"
              >
                <input
                  type="checkbox"
                  checked={localFilters.agencies[a.id]}
                  onChange={() => handleToggleAgency(a.id)}
                  className="w-4 h-4 accent-primary-container cursor-pointer"
                />
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${a.dot}`} />
                <span className="flex-1 min-w-0">
                  <span className="block font-sans text-sm font-medium text-on-surface">{a.domain}</span>
                  <span className="block font-sans text-xs text-on-surface-variant truncate">{a.desc}</span>
                </span>
                {a.note && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-warning/12 text-warning font-sans text-[11px] font-medium">
                    {a.note}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-sans text-sm font-medium text-on-surface">Exclure les rediffusions tierces</p>
            <p className="font-sans text-xs text-on-surface-variant">
              Ne garde que reuters.com, bloomberg.com et afp.com. À n’activer qu’avec « Agences seules », sinon le
              flux sera presque vide.
            </p>
          </div>
          <Switch
            checked={localFilters.excludeThirdParty}
            onChange={() => updateBoth({ ...localFilters, excludeThirdParty: !localFilters.excludeThirdParty })}
            label="Exclure les rediffusions tierces"
          />
        </div>
      </Section>

      {/* 3. Période, tri, langue, volume */}
      <Section title="Période et affichage">
        <div className="flex flex-col gap-2">
          <FieldLabel>Période</FieldLabel>
          <Segmented
            label="Période de recherche"
            fill
            value={localFilters.timeWindow}
            onChange={(v) => updateBoth({ ...localFilters, timeWindow: v })}
            options={TIME_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
          />
          {localFilters.timeWindow === 'manual' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="flex flex-col gap-1">
                <span className="font-sans text-xs text-on-surface-variant">Début (UTC, AAAA-MM-JJ HH:mm)</span>
                <input
                  type="text"
                  value={localFilters.startDate}
                  onChange={(e) => updateBoth({ ...localFilters, startDate: e.target.value })}
                  placeholder="2026-12-01 00:00"
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-sans text-xs text-on-surface-variant">Fin (UTC, AAAA-MM-JJ HH:mm)</span>
                <input
                  type="text"
                  value={localFilters.endDate}
                  onChange={(e) => updateBoth({ ...localFilters, endDate: e.target.value })}
                  placeholder="2026-12-13 23:59"
                  className={`${inputClass} font-mono`}
                />
              </label>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <FieldLabel>Tri</FieldLabel>
            <Segmented
              label="Tri GDELT"
              fill
              value={localFilters.sortMode}
              onChange={(v) => updateBoth({ ...localFilters, sortMode: v })}
              options={[
                { id: 'recent', label: 'Récentes', title: 'DateDesc' },
                { id: 'relevance', label: 'Pertinence', title: 'HybridRel' },
              ]}
            />
          </div>
          <div className="flex flex-col gap-2">
            <FieldLabel>Langue</FieldLabel>
            <Segmented
              label="Langue des articles"
              fill
              value={localFilters.language}
              onChange={(v) => updateBoth({ ...localFilters, language: v })}
              options={[
                { id: 'FR', label: 'FR', title: 'Français' },
                { id: 'EN', label: 'EN', title: 'Anglais' },
                { id: 'ALL', label: 'ALL', title: 'Toutes langues' },
              ]}
            />
          </div>
          <div className="flex flex-col gap-2">
            <FieldLabel>Articles par requête</FieldLabel>
            <Segmented
              label="Nombre maximal d’articles"
              fill
              value={localFilters.batchLimit}
              onChange={(v) => updateBoth({ ...localFilters, batchLimit: v })}
              options={[25, 50, 100].map((n) => ({ id: n, label: String(n) }))}
            />
          </div>
        </div>
      </Section>

      {/* 4. Préréglages */}
      <Section
        title="Préréglages"
        description="Enregistrez la combinaison actuelle pour la retrouver en un geste (stockée sur cet appareil)."
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Nom du préréglage (ex: BCE & Taux FR)..."
            aria-label="Nom du préréglage"
            className={`${inputClass} flex-1 h-10`}
          />
          <button
            type="button"
            onClick={handleSaveCurrentPreset}
            disabled={!onSavePreset}
            className="shrink-0 inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-surface-container-high font-sans text-sm font-medium text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-50"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              bookmark_add
            </span>
            Enregistrer
          </button>
        </div>

        {savedPresetMsg && (
          <p role="status" className="font-sans text-sm text-success">
            {savedPresetMsg}
          </p>
        )}

        {presets.length > 0 && (
          <ul className="flex flex-col divide-y divide-surface-container-high rounded-xl border border-surface-container-high overflow-hidden">
            {presets.map((preset) => (
              <li key={preset.id} className="flex items-center gap-2 pr-1.5 bg-surface-container-lowest/40">
                <button
                  type="button"
                  onClick={() => updateBoth(preset.filters)}
                  className="flex-1 min-w-0 text-left px-3 py-2.5 hover:bg-surface-container transition-colors"
                >
                  <span className="block font-sans text-sm font-medium text-on-surface truncate">{preset.name}</span>
                  <span className="block font-sans text-xs text-on-surface-variant">
                    {preset.filters.language} · {preset.filters.timeWindow} · max {preset.filters.batchLimit}
                  </span>
                </button>
                {onDeletePreset && (
                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    aria-label={`Supprimer préréglage ${preset.name}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-danger hover:bg-danger/10 transition-colors"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[19px]">
                      delete
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* 5. Requête technique, repliée */}
      <details className="group rounded-2xl bg-surface-container-low border border-surface-container-high">
        <summary className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 cursor-pointer font-sans text-sm text-on-surface-variant hover:text-on-surface">
          <span>Requête GDELT générée</span>
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] transition-transform group-open:rotate-180">
            expand_more
          </span>
        </summary>
        <div className="flex flex-col gap-2 px-4 sm:px-5 pb-4">
          <code className="block p-3 rounded-lg bg-surface-container-lowest border border-surface-container-high font-mono text-xs leading-relaxed text-on-surface break-all select-all">
            {gdeltQueryPreview}
          </code>
          <button
            type="button"
            onClick={handleCopyQuery}
            className="self-start inline-flex items-center gap-1 font-sans text-xs font-medium text-primary hover:underline"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
              {copiedQuery ? 'done' : 'content_copy'}
            </span>
            {copiedQuery ? 'Copié !' : 'Copier l’URL'}
          </button>
        </div>
      </details>

      {/* Barre d'application collante */}
      <div className="fixed inset-x-0 z-30 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] lg:bottom-0 px-3 sm:px-6 pb-3 pt-6 bg-gradient-to-t from-surface via-surface/95 to-transparent pointer-events-none">
        <div className="max-w-3xl mx-auto flex flex-col gap-2 pointer-events-auto">
          {queryWarnings.length > 0 && (
            <ul className="px-3 py-2 rounded-xl bg-warning/10 border border-warning/30 font-sans text-xs text-on-surface space-y-0.5">
              {queryWarnings.map((w) => (
                <li key={w} className="flex gap-1.5">
                  <span aria-hidden="true" className="material-symbols-outlined text-warning text-[15px]">
                    warning
                  </span>
                  {w}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-3 p-2 pl-4 rounded-2xl bg-surface-container-low border border-surface-container-high shadow-lg">
            <p className="flex-1 min-w-0 font-sans text-xs text-on-surface-variant">
              <span className="block font-medium text-on-surface truncate">
                {isDirty ? 'Modifications non appliquées' : 'Filtres à jour'}
              </span>
              <span className="block truncate">
                {localMatchingCount} / {activeDispatches.length} dépêches chargées correspondent
              </span>
            </p>
            <button
              type="button"
              onClick={() => onApply(localFilters)}
              aria-label="Appliquer les filtres et actualiser le flux"
              className="shrink-0 inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                search_check
              </span>
              Appliquer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
