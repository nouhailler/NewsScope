import React, { useMemo, useState } from 'react';
import { Dispatch } from '../types';
import { calculateSha256 } from '../services/gdeltNormalizer';

interface JsonInspectorModalProps {
  dispatch?: Dispatch | null;
  onClose: () => void;
}

interface LeafEntry {
  section: string;
  key: string;
  value: string;
}

export const JsonInspectorModal: React.FC<JsonInspectorModalProps> = ({
  dispatch,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'tree' | 'raw' | 'signatures'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [isExpandedAll, setIsExpandedAll] = useState(true);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    ingestion: true,
    article: true,
    gkg_telemetry: true,
    pwa_cache_metadata: true,
  });
  const [copiedStatus, setCopiedStatus] = useState<string | null>(null);

  const jsonPayload = useMemo(() => {
    const resolvedDomain =
      dispatch?.sourceDomain ||
      dispatch?.thirdPartySource ||
      (dispatch?.agency === 'reuters'
        ? 'reuters.com'
        : dispatch?.agency === 'bloomberg'
        ? 'bloomberg.com'
        : dispatch?.agency === 'afp'
        ? 'afp.com'
        : null);

    return {
      ingestion: {
        doc_id: dispatch?.gkgId ?? null,
        provenance: dispatch?.provenance ?? null,
        is_mock: dispatch?.isMock ?? false,
        timestamp_utc: dispatch?.timestamp || null,
        fetched_at: dispatch?.fetchedAt ?? null,
      },
      article: {
        source_domain: resolvedDomain,
        agency: dispatch?.agency ?? null,
        is_canonical: dispatch?.isCanonical ?? false,
        canonical_url: dispatch?.canonicalUrl ?? null,
        cleaned_url: dispatch?.cleanedUrl ?? null,
        title: dispatch?.title ?? null,
        language: dispatch?.language ?? null,
        word_count: dispatch?.wordCount ?? null,
      },
      gkg_telemetry: {
        confidence_score: dispatch?.confidenceScore ?? null,
        sentiment_score: dispatch?.sentimentScore ?? null,
        media_velocity: dispatch?.mediaVelocity ?? null,
        thematic_tags: dispatch?.thematicTags ?? [],
      },
      pwa_cache_metadata: {
        storage_key: dispatch?.id ?? null,
        sha256: dispatch?.sha256 ?? null,
        cached_at: dispatch?.cachedAt ?? null,
        archived_at: dispatch?.archivedAt ?? null,
        removed_trackers_count: dispatch?.removedTrackersCount ?? 0,
      },
    };
  }, [dispatch]);

  const payloadBytes = useMemo(() => {
    const text = JSON.stringify(jsonPayload, null, 2);
    const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length;
    return `${(bytes / 1024).toFixed(1)} KO`;
  }, [jsonPayload]);

  const leafEntries = useMemo<LeafEntry[]>(() => {
    const rows: LeafEntry[] = [];
    Object.entries(jsonPayload).forEach(([section, obj]) => {
      Object.entries(obj).forEach(([key, val]) => {
        rows.push({
          section,
          key,
          value: Array.isArray(val) ? JSON.stringify(val) : String(val),
        });
      });
    });
    return rows;
  }, [jsonPayload]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingLeaves = useMemo(() => {
    if (!normalizedQuery) return leafEntries;
    return leafEntries.filter(
      (entry) =>
        entry.section.toLowerCase().includes(normalizedQuery) ||
        entry.key.toLowerCase().includes(normalizedQuery) ||
        entry.value.toLowerCase().includes(normalizedQuery)
    );
  }, [leafEntries, normalizedQuery]);

  const shaVerification = useMemo(() => {
    if (!dispatch) return { status: 'missing', computed: '' };
    if (dispatch.isMock) return { status: 'demo', computed: dispatch.sha256 };
    const computed = calculateSha256(`${dispatch.canonicalUrl}::${dispatch.title}`);
    return {
      status: computed === dispatch.sha256 ? 'valid' : 'mismatch',
      computed,
    };
  }, [dispatch]);

  const toggleNode = (nodeKey: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeKey]: !prev[nodeKey],
    }));
  };

  const handleExpandAll = (expand: boolean) => {
    setIsExpandedAll(expand);
    setExpandedNodes({
      ingestion: expand,
      article: expand,
      gkg_telemetry: expand,
      pwa_cache_metadata: expand,
    });
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedStatus(label);
    setTimeout(() => setCopiedStatus(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md">
      <div
        className="relative w-full max-w-2xl max-h-[92vh] flex flex-col bg-surface rounded-xl overflow-hidden shadow-2xl border border-primary-container/30 font-['Geist'] text-xs text-on-surface"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header */}
        <div className="bg-surface-container p-3.5 flex flex-col space-y-3 border-b border-surface-container-high">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center shrink-0 text-primary-container">
                <span className="material-symbols-outlined text-[19px]">data_object</span>
              </div>
              <div className="min-w-0 flex flex-col">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-['Newsreader'] text-sm sm:text-base text-on-surface font-semibold truncate">
                    Inspecteur Payload JSON Réel
                  </h2>
                  <span className="px-1.5 py-0.2 rounded bg-surface-container-high text-on-surface-variant font-mono text-[10px]">
                    {payloadBytes}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-on-surface-variant/80 truncate">
                  {dispatch?.isMock ? 'DÉMO' : 'GDELT DOC 2.0'} • Paquet #{dispatch?.gkgId || 'N/A'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => handleCopy(JSON.stringify(jsonPayload, null, 2), 'JSON complet copié !')}
                aria-label="Copier le payload"
                className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface flex items-center justify-center transition-colors"
                title="Copier le JSON complet"
              >
                <span className="material-symbols-outlined text-[16px]">content_copy</span>
              </button>
              <button
                onClick={onClose}
                aria-label="Fermer l'inspecteur"
                className="w-8 h-8 rounded-lg bg-surface-container-high text-on-surface-variant hover:text-on-surface hover:bg-surface-bright flex items-center justify-center transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-surface-container-lowest p-1 rounded-lg border border-surface-container-high">
            <button
              onClick={() => setActiveTab('tree')}
              className={`flex-1 py-1.5 px-2.5 rounded flex items-center justify-center gap-1.5 font-semibold text-xs transition-colors ${
                activeTab === 'tree'
                  ? 'bg-surface-container-high text-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">account_tree</span>
              <span>Arborescence</span>
            </button>
            <button
              onClick={() => setActiveTab('raw')}
              className={`flex-1 py-1.5 px-2.5 rounded flex items-center justify-center gap-1.5 font-semibold text-xs transition-colors ${
                activeTab === 'raw'
                  ? 'bg-surface-container-high text-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">code</span>
              <span>Texte Brut</span>
            </button>
            <button
              onClick={() => setActiveTab('signatures')}
              className={`flex-1 py-1.5 px-2.5 rounded flex items-center justify-center gap-1.5 font-semibold text-xs transition-colors ${
                activeTab === 'signatures'
                  ? 'bg-surface-container-high text-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">verified_user</span>
              <span>Signatures</span>
            </button>
          </div>
        </div>

        {/* 2. Dynamic Search Bar */}
        <div className="bg-surface-container-lowest p-3 flex flex-col space-y-1.5 border-b border-surface-container-high">
          <div className="flex items-center gap-2 bg-surface-container px-3 py-1.5 rounded-lg border border-surface-container-high">
            <span className="material-symbols-outlined text-secondary text-[18px]">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer clés ou valeurs (ex: provenance, domain, sha256)..."
              className="flex-1 min-w-0 bg-transparent text-on-surface font-mono text-xs focus:outline-none"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded bg-surface-container-high text-primary font-mono text-[11px] font-semibold">
                {matchingLeaves.length} / {leafEntries.length}
              </span>
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer le filtre"
                  className="w-5 h-5 rounded flex items-center justify-center text-outline hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-[14px]">cancel</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3. Central Content View */}
        <div className="flex-1 overflow-y-auto p-3.5 font-mono text-xs max-h-[48vh] space-y-2">
          {activeTab === 'tree' && (
            <div className="space-y-2 text-left">
              <div className="flex items-center justify-between pb-2 border-b border-surface-container-high text-[11px] text-on-surface-variant">
                <button
                  onClick={() => handleExpandAll(!isExpandedAll)}
                  className="flex items-center gap-1 text-primary-container hover:text-primary"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {isExpandedAll ? 'unfold_less' : 'unfold_more'}
                  </span>
                  <span>{isExpandedAll ? 'Tout replier' : 'Tout déplier'}</span>
                </button>
                <span className="text-primary">
                  {matchingLeaves.length} champ(s) affiché(s)
                </span>
              </div>

              {matchingLeaves.length === 0 ? (
                <div className="p-4 text-center text-outline">
                  Aucun champ ne correspond à « {searchQuery} ».
                </div>
              ) : (
                Object.entries(jsonPayload).map(([sectionName, sectionObj]) => {
                  const entries = Object.entries(sectionObj).filter(([k, v]) => {
                    if (!normalizedQuery) return true;
                    const strVal = Array.isArray(v) ? JSON.stringify(v) : String(v);
                    return (
                      sectionName.toLowerCase().includes(normalizedQuery) ||
                      k.toLowerCase().includes(normalizedQuery) ||
                      strVal.toLowerCase().includes(normalizedQuery)
                    );
                  });

                  if (entries.length === 0) return null;
                  const isOpen = normalizedQuery ? true : expandedNodes[sectionName];

                  return (
                    <div
                      key={sectionName}
                      className="rounded-lg border border-surface-container-high bg-surface-container-low p-2 space-y-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleNode(sectionName)}
                        className="w-full flex items-center justify-between text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-primary-container text-[15px]">
                            {isOpen ? 'expand_more' : 'chevron_right'}
                          </span>
                          <span className="text-primary font-semibold">{sectionName}</span>
                          <span className="text-outline text-[11px]">
                            : Object({entries.length})
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="pl-4 space-y-1 border-l border-surface-container-high text-[11px]">
                          {entries.map(([k, v]) => (
                            <div
                              key={k}
                              className="flex items-start justify-between gap-2 py-0.5 border-b border-surface-container-high/30 last:border-none"
                            >
                              <span className="text-secondary shrink-0">"{k}" :</span>
                              <span className="text-on-surface break-all text-right">
                                {v === null
                                  ? 'null'
                                  : Array.isArray(v)
                                  ? JSON.stringify(v)
                                  : typeof v === 'string'
                                  ? `"${v}"`
                                  : String(v)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'raw' && (
            <pre className="p-3 bg-surface-container-lowest rounded-lg border border-surface-container-high leading-relaxed text-primary-fixed overflow-x-auto text-[11px] select-all">
              {JSON.stringify(jsonPayload, null, 2)}
            </pre>
          )}

          {activeTab === 'signatures' && (
            <div className="space-y-3 font-mono text-[11px]">
              <div className="p-3 rounded-lg bg-surface-container border border-surface-container-high space-y-1.5">
                <span className="text-primary-container font-bold block">
                  Empreinte Cryptographique SHA-256
                </span>
                <p className="text-on-surface break-all bg-surface-container-lowest p-2 rounded border border-surface-container-high">
                  {dispatch?.sha256 || 'Non disponible'}
                </p>
                <span
                  className={`flex items-center gap-1 font-semibold text-[10px] ${
                    shaVerification.status === 'valid'
                      ? 'text-success'
                      : shaVerification.status === 'demo'
                      ? 'text-warning'
                      : 'text-danger'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {shaVerification.status === 'valid' ? 'verified' : 'info'}
                  </span>
                  {shaVerification.status === 'valid'
                    ? 'Empreinte FIPS 180-4 vérifiée par recalcul local'
                    : shaVerification.status === 'demo'
                    ? 'Donnée de démonstration : empreinte synthétique'
                    : 'Empreinte non vérifiée ou modifiée'}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-surface-container border border-surface-container-high space-y-1">
                <span className="text-secondary font-bold block">
                  Attribution & Provenance
                </span>
                <div className="flex items-center justify-between text-on-surface-variant gap-2">
                  <span>Provenance :</span>
                  <span className="text-on-surface uppercase">{dispatch?.provenance || 'N/A'}</span>
                </div>
                <div className="flex items-center justify-between text-on-surface-variant gap-2">
                  <span>Domaine réel :</span>
                  <span className="text-primary">
                    {jsonPayload.article.source_domain || 'non déterminé'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-on-surface-variant gap-2">
                  <span>Horodatage UTC :</span>
                  <span className="text-on-surface">{dispatch?.timestamp || 'Inconnu'}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 4. Bottom Footer & Actions */}
        <div className="bg-surface-container p-3 flex flex-col space-y-2 border-t border-surface-container-high">
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant bg-surface-container-lowest px-3 py-1.5 rounded border border-surface-container-high">
            <span className="truncate">
              {copiedStatus ||
                (normalizedQuery
                  ? `Filtre actif : « ${searchQuery} » • ${matchingLeaves.length} correspondance(s)`
                  : `Toutes les clés réelles affichées (${leafEntries.length})`)}
            </span>
            <span className="font-mono text-success font-semibold shrink-0 pl-1">
              JSON Valide ✓
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                handleCopy(JSON.stringify(matchingLeaves, null, 2), 'Champs filtrés copiés !')
              }
              className="flex-1 py-2 px-3 rounded bg-surface-container-high hover:bg-surface-bright text-on-surface font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors border border-surface-container-high"
            >
              <span className="material-symbols-outlined text-[15px]">content_copy</span>
              <span>Copier la sélection</span>
            </button>

            <button
              onClick={onClose}
              className="flex-1 py-2 px-3 rounded bg-primary-container hover:bg-primary text-on-primary-container font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <span className="material-symbols-outlined text-[16px]">done</span>
              <span>Fermer l'inspecteur</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
