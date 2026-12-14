import React, { useEffect, useMemo, useState } from 'react';
import { Dispatch, FilterState, SavedPreset, SourceScope } from '../types';
import { buildGdeltQueryUrl, buildGdeltQuery, PRESS_SOURCES } from '../services/gdeltService';
import { createDefaultFilters } from '../utils/filterDefaults';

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

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-4 space-y-4 pb-28 pt-2">
      {/* Title */}
      <div className="flex items-start justify-between gap-3 pt-1 pb-1">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
            <span className="font-mono text-[11px] text-primary uppercase tracking-widest font-semibold">
              Moteur GDELT DOC 2.0 • Requête à la validation
            </span>
          </div>
          <h1 className="font-['Newsreader'] text-xl sm:text-2xl text-on-surface font-semibold tracking-tight">
            Filtres & Requêtes Avancées
          </h1>
        </div>

        <button
          onClick={handleReset}
          className="h-9 px-3 flex items-center gap-1.5 rounded bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors shadow-sm shrink-0 font-['Geist'] text-xs font-semibold"
          title="Réinitialiser tous les filtres"
        >
          <span className="material-symbols-outlined text-[16px] text-primary">
            restart_alt
          </span>
          <span>Rétablir</span>
        </button>
      </div>

      {/* Real Query Scope Strip (Zero invented throughput) */}
      <div className="flex items-center justify-between px-3 py-2 rounded bg-surface-container-low border border-surface-container-high text-xs font-mono flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-primary">dns</span>
          <span className="text-on-surface-variant">
            Requête envoyée uniquement sur validation (cooldown 5s respecté)
          </span>
        </div>
        <span className="text-primary font-semibold">
          {localMatchingCount} / {activeDispatches.length} chargées compatibles
        </span>
      </div>

      {/* Section 1: Agences & Domaines Autorisés */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">feed</span>
            <h2 className="font-['Geist'] text-xs uppercase font-bold tracking-wider text-on-surface">
              Agences & Domaines Autorisés
            </h2>
          </div>
          <span className="font-mono text-xs text-primary font-semibold">
            {activeAgencyCount} / 3 Actifs
          </span>
        </div>

        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Périmètre des sources">
          <div className="grid grid-cols-3 gap-1.5">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={currentScope === opt.id}
                onClick={() => updateBoth({ ...localFilters, sourceScope: opt.id })}
                className={`px-2 py-2 rounded-lg font-['Geist'] text-xs font-semibold border transition-colors ${
                  currentScope === opt.id
                    ? 'bg-primary-container text-on-primary border-primary-container'
                    : 'bg-surface-container text-on-surface-variant border-surface-container-high hover:bg-surface-container-high'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="font-['Source_Serif_4'] text-[11px] text-on-surface-variant px-1">
            {SCOPE_OPTIONS.find((o) => o.id === currentScope)?.hint}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          {/* Reuters */}
          <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer select-none border border-surface-container-high">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={localFilters.agencies.reuters}
                onChange={() => handleToggleAgency('reuters')}
                className="w-4 h-4 rounded-sm bg-surface-container-lowest text-primary-container accent-primary-container cursor-pointer"
              />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-on-surface">
                    reuters.com
                  </span>
                  <span className="px-1.5 py-0.2 rounded text-[9px] font-mono uppercase tracking-wider font-bold bg-surface-container-high text-primary">
                    Filtre serveur GDELT
                  </span>
                </div>
                <span className="font-['Source_Serif_4'] text-xs text-on-surface-variant truncate">
                  Flux international, géopolitique & finance
                </span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold text-secondary bg-secondary/10 shrink-0">
              REUTERS
            </span>
          </label>

          {/* Bloomberg */}
          <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer select-none border border-surface-container-high">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={localFilters.agencies.bloomberg}
                onChange={() => handleToggleAgency('bloomberg')}
                className="w-4 h-4 rounded-sm bg-surface-container-lowest text-primary-container accent-primary-container cursor-pointer"
              />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-on-surface">
                    bloomberg.com
                  </span>
                  <span className="px-1.5 py-0.2 rounded text-[9px] font-mono uppercase tracking-wider font-bold bg-surface-container-high text-primary">
                    Filtre serveur GDELT
                  </span>
                </div>
                <span className="font-['Source_Serif_4'] text-xs text-on-surface-variant truncate">
                  Marchés de capitaux, macroéconomie & devises
                </span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold text-tertiary bg-tertiary/10 shrink-0">
              BLOOMBERG
            </span>
          </label>

          {/* AFP */}
          <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer select-none border border-surface-container-high">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={localFilters.agencies.afp}
                onChange={() => handleToggleAgency('afp')}
                className="w-4 h-4 rounded-sm bg-surface-container-lowest text-primary-container accent-primary-container cursor-pointer"
              />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-on-surface">afp.com</span>
                  <span className="px-1.5 py-0.2 rounded text-[9px] font-mono uppercase tracking-wider font-bold bg-warning/10 text-warning">
                    Volume public variable
                  </span>
                </div>
                <span className="font-['Source_Serif_4'] text-xs text-on-surface-variant truncate">
                  Dépêches publiques afp.com indexées par GDELT
                </span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold text-primary bg-primary/10 shrink-0">
              AFP
            </span>
          </label>
        </div>

        {/* Exclusion Switch */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low border border-surface-container-high">
          <div className="flex items-start gap-2.5 min-w-0 pr-2">
            <span className="material-symbols-outlined text-[18px] text-secondary mt-0.5 shrink-0">
              shield_lock
            </span>
            <div className="flex flex-col text-xs">
              <span className="font-['Geist'] text-on-surface font-semibold">
                Exclure strictement les rediffusions & domaines tiers (filtre client)
              </span>
              <span className="font-['Source_Serif_4'] text-on-surface-variant text-[11px]">
                N’affiche que les articles dont l’hôte appartient à reuters.com, bloomberg.com ou afp.com. À activer seulement avec un périmètre « Agences seules », sinon le flux sera presque vide.
              </span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={localFilters.excludeThirdParty}
            aria-label="Exclure les rediffusions tierces"
            onClick={() =>
              updateBoth({
                ...localFilters,
                excludeThirdParty: !localFilters.excludeThirdParty,
              })
            }
            className={`w-10 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${
              localFilters.excludeThirdParty ? 'bg-primary-container' : 'bg-surface-container-highest'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                localFilters.excludeThirdParty ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Section 2: Recherche Thématique & Syntaxe */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">
              terminal
            </span>
            <h2 className="font-['Geist'] text-xs uppercase font-bold tracking-wider text-on-surface">
              Recherche Thématique & Syntaxe
            </h2>
          </div>
          <span className="font-mono text-xs text-on-surface-variant">Lexique GDELT</span>
        </div>

        <div className="relative flex items-center">
          <span className="material-symbols-outlined absolute left-3 text-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="text"
            value={localFilters.keyword}
            onChange={(e) => updateBoth({ ...localFilters, keyword: e.target.value })}
            placeholder="ex: inflation, semi-conducteurs, taux BCE..."
            className="w-full h-11 pl-10 pr-20 bg-surface-container-lowest rounded-lg text-on-surface placeholder:text-outline font-mono text-xs focus:outline-none focus:bg-surface-container border border-surface-container-high shadow-inner"
          />
          {localFilters.keyword && (
            <button
              onClick={() => updateBoth({ ...localFilters, keyword: '' })}
              className="absolute right-2 px-2 py-1 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface font-mono text-[10px]"
            >
              CLR ⌫
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <span className="font-['Geist'] text-[11px] uppercase tracking-wider text-on-surface-variant shrink-0 mr-1">
            Opérateurs:
          </span>
          {['OR', 'NOT', '"Expression exacte"'].map((op) => (
            <button
              key={op}
              onClick={() => handleAddOperator(op)}
              className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary font-mono text-[11px] shrink-0 border border-surface-container-high"
            >
              {op}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          <span className="font-['Geist'] text-[11px] uppercase tracking-wider text-on-surface-variant">
            Faisceaux d'intérêt actifs (injectés si mot-clé libre vide)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {topicsList.map((t) => {
              const isActive = localFilters.activeTopics.includes(t.label);
              return (
                <button
                  key={t.id}
                  onClick={() => handleToggleTopic(t.label)}
                  className={`px-3 py-1.5 rounded-lg font-['Geist'] text-xs flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container font-semibold shadow-sm'
                      : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-surface-container-high'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">{t.icon}</span>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Plage Temporelle & Ordonnancement */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">schedule</span>
            <h2 className="font-['Geist'] text-xs uppercase font-bold tracking-wider text-on-surface">
              Plage Temporelle & Ordonnancement
            </h2>
          </div>
          <span className="font-mono text-xs text-secondary font-semibold">
            Fenêtre active: {localFilters.timeWindow}
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-lg bg-surface-container-lowest border border-surface-container-high">
          {(['6h', '24h', '3d', '7d', '30d', 'manual'] as const).map((tw) => {
            const labels: Record<string, string> = {
              '6h': '6 heures',
              '24h': '24 heures',
              '3d': '3 jours',
              '7d': '7 jours',
              '30d': '30 jours',
              manual: 'Manuel',
            };
            const isSelected = localFilters.timeWindow === tw;
            return (
              <button
                key={tw}
                onClick={() => updateBoth({ ...localFilters, timeWindow: tw })}
                className={`py-2 text-center rounded font-['Geist'] text-xs transition-colors ${
                  isSelected
                    ? 'bg-primary text-on-primary font-semibold shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {labels[tw]}
              </button>
            );
          })}
        </div>

        {/* Editable UTC Date Boundary Inputs (active when timeWindow === 'manual') */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-xs">
          <label className="flex flex-col p-2.5 rounded bg-surface-container border border-surface-container-high gap-1">
            <span className="text-[10px] text-on-surface-variant uppercase font-['Geist']">
              Date Début (UTC YYYY-MM-DD HH:mm)
            </span>
            <input
              type="text"
              value={localFilters.startDate}
              disabled={localFilters.timeWindow !== 'manual'}
              onChange={(e) => updateBoth({ ...localFilters, startDate: e.target.value })}
              placeholder="2026-12-01 00:00"
              className="bg-surface-container-lowest px-2 py-1.5 rounded border border-surface-container-high text-on-surface font-semibold focus:outline-none focus:border-primary-container disabled:opacity-50"
            />
          </label>

          <label className="flex flex-col p-2.5 rounded bg-surface-container border border-surface-container-high gap-1">
            <span className="text-[10px] text-on-surface-variant uppercase font-['Geist']">
              Date Fin (UTC YYYY-MM-DD HH:mm)
            </span>
            <input
              type="text"
              value={localFilters.endDate}
              disabled={localFilters.timeWindow !== 'manual'}
              onChange={(e) => updateBoth({ ...localFilters, endDate: e.target.value })}
              placeholder="2026-12-13 23:59"
              className="bg-surface-container-lowest px-2 py-1.5 rounded border border-surface-container-high text-on-surface font-semibold focus:outline-none focus:border-primary-container disabled:opacity-50"
            />
          </label>
        </div>

        {/* Sort Order */}
        <div className="flex flex-col gap-1.5 pt-1">
          <span className="font-['Geist'] text-[11px] uppercase tracking-wider text-on-surface-variant">
            Mode de Tri GDELT
          </span>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-surface-container cursor-pointer select-none border border-surface-container-high">
              <input
                type="radio"
                name="sort-order"
                checked={localFilters.sortMode === 'recent'}
                onChange={() => updateBoth({ ...localFilters, sortMode: 'recent' })}
                className="w-4 h-4 text-primary-container accent-primary-container cursor-pointer"
              />
              <div className="flex flex-col min-w-0">
                <span className="font-['Geist'] text-xs text-on-surface font-semibold">
                  Chrono Récent
                </span>
                <span className="font-mono text-[10px] text-on-surface-variant">
                  DateDesc (Temps réel)
                </span>
              </div>
            </label>

            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-surface-container cursor-pointer select-none border border-surface-container-high">
              <input
                type="radio"
                name="sort-order"
                checked={localFilters.sortMode === 'relevance'}
                onChange={() => updateBoth({ ...localFilters, sortMode: 'relevance' })}
                className="w-4 h-4 text-primary-container accent-primary-container cursor-pointer"
              />
              <div className="flex flex-col min-w-0">
                <span className="font-['Geist'] text-xs text-on-surface font-semibold">
                  Tone / Impact
                </span>
                <span className="font-mono text-[10px] text-on-surface-variant">ToneDesc GDELT</span>
              </div>
            </label>
          </div>
        </div>
      </section>

      {/* Section 4: Paramètres d'Ingestion & Sécurité */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">tune</span>
            <h2 className="font-['Geist'] text-xs uppercase font-bold tracking-wider text-on-surface">
              Paramètres d'Ingestion & Sécurité
            </h2>
          </div>
        </div>

        {/* Language Selector */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container border border-surface-container-high">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">
              translate
            </span>
            <span className="font-['Geist'] text-xs text-on-surface font-semibold">
              Langues Cibles (GDELT sourcelang)
            </span>
          </div>
          <div className="flex items-center gap-1 font-mono text-xs">
            {(['FR', 'EN', 'ALL'] as const).map((l) => (
              <button
                key={l}
                onClick={() => updateBoth({ ...localFilters, language: l })}
                className={`px-2.5 py-1 rounded font-bold transition-colors ${
                  localFilters.language === l
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {/* Batch Ceiling */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container border border-surface-container-high">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">dataset</span>
            <span className="font-['Geist'] text-xs text-on-surface font-semibold">
              Plafond par requête (maxrecords)
            </span>
          </div>
          <div className="flex items-center gap-1 font-mono text-xs">
            {[25, 50, 100].map((num) => (
              <button
                key={num}
                onClick={() => updateBoth({ ...localFilters, batchLimit: num })}
                className={`px-2.5 py-1 rounded font-bold transition-colors ${
                  localFilters.batchLimit === num
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {num === 100 ? '100 max' : num}
              </button>
            ))}
          </div>
        </div>

        {/* Live GDELT Query Terminal Preview */}
        <div className="flex flex-col rounded-lg bg-surface-container-lowest p-3 border border-surface-container-high shadow-inner space-y-1.5">
          <div className="flex items-center justify-between pb-1 border-b border-surface-container-high/60">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary-container" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-variant">
                Payload réel envoyé à /api/gdelt
              </span>
            </div>
            <button
              onClick={handleCopyQuery}
              className="flex items-center gap-1 text-[11px] font-mono text-primary hover:text-primary-container"
            >
              <span className="material-symbols-outlined text-[13px]">
                {copiedQuery ? 'done' : 'content_copy'}
              </span>
              <span>{copiedQuery ? 'Copié !' : 'Copier URL'}</span>
            </button>
          </div>
          <code className="font-mono text-[11px] leading-relaxed text-primary-fixed break-all bg-surface-container/60 p-2 rounded block select-all">
            {gdeltQueryPreview}
          </code>
          {queryWarnings.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[11px] text-warning font-mono">
              {queryWarnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Section 5: Préréglages persistés dans IndexedDB */}
      <section className="flex flex-col gap-2 p-3 rounded-xl bg-surface-container-low border border-surface-container-high">
        <div className="flex items-center justify-between">
          <span className="font-['Geist'] text-xs font-bold uppercase tracking-wider text-on-surface">
            Préréglages sauvegardés ({presets.length})
          </span>
          <span className="font-mono text-[10px] text-primary">IndexedDB · presets</span>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Nom du préréglage (ex: BCE & Taux FR)..."
            className="flex-1 h-9 px-3 rounded bg-surface-container-lowest border border-surface-container-high font-mono text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container"
          />
          <button
            onClick={handleSaveCurrentPreset}
            disabled={!onSavePreset}
            className="h-9 px-3 rounded bg-surface-container hover:bg-surface-container-high text-secondary font-['Geist'] text-xs font-semibold flex items-center gap-1.5 border border-surface-container-high disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[15px]">bookmark_add</span>
            <span>Enregistrer</span>
          </button>
        </div>

        {savedPresetMsg && (
          <div className="p-2 rounded bg-success/15 text-success font-mono text-[11px] border border-success/30">
            {savedPresetMsg}
          </div>
        )}

        {presets.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-1">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className="flex items-center justify-between gap-2 p-2 rounded bg-surface-container border border-surface-container-high"
              >
                <button
                  onClick={() => updateBoth(preset.filters)}
                  className="flex-1 text-left min-w-0"
                >
                  <span className="font-['Geist'] text-xs font-semibold text-on-surface block truncate hover:text-primary">
                    {preset.name}
                  </span>
                  <span className="font-mono text-[10px] text-outline">
                    {preset.filters.language} · {preset.filters.timeWindow} · max {preset.filters.batchLimit}
                  </span>
                </button>
                {onDeletePreset && (
                  <button
                    onClick={() => onDeletePreset(preset.id)}
                    aria-label={`Supprimer préréglage ${preset.name}`}
                    className="p-1.5 rounded text-outline hover:text-error hover:bg-surface-container-high"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Primary Apply Action */}
      <div className="flex flex-col gap-2 pt-2">
        <button
          onClick={() => onApply(localFilters)}
          className="w-full h-12 flex items-center justify-center gap-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary-container font-['Geist'] text-sm font-bold shadow-lg transition-transform active:scale-[0.99]"
        >
          <span className="material-symbols-outlined text-[20px]">search_check</span>
          <span>Appliquer les filtres et actualiser le flux</span>
        </button>
      </div>
    </div>
  );
};
