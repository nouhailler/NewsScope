import React, { useEffect, useState } from 'react';
import { LiveFetchState } from '../types';
import { getStorageDiagnostics } from '../utils/indexedDB';
import { exportAuditReportMarkdown } from '../utils/storage';

interface AProposViewProps {
  onOpenAuditModal: () => void;
  favoritesCount: number;
  liveState?: LiveFetchState;
  isOffline?: boolean;
}

export const AProposView: React.FC<AProposViewProps> = ({
  onOpenAuditModal,
  favoritesCount,
  liveState,
  isOffline = false,
}) => {
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [swActiveLabel, setSwActiveLabel] = useState('Vérification...');
  const [idbLabel, setIdbLabel] = useState('Vérification...');

  const runRealSystemCheck = async (showBanner: boolean) => {
    if (showBanner) setTestRunning(true);
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    try {
      const [diag, swReg] = await Promise.all([
        getStorageDiagnostics(),
        typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? navigator.serviceWorker.getRegistration().catch(() => undefined)
          : Promise.resolve(undefined),
      ]);

      const swState = swReg?.active
        ? 'ACTIF (sw.js v2.0.0)'
        : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? 'NON ENREGISTRÉ'
        : 'NON SUPPORTÉ';
      setSwActiveLabel(swState);

      const idbState = diag.available
        ? `CONNECTÉ (${diag.favoritesCount} fav · ${diag.archivedCount} arch · ${diag.cachedCount} cache)`
        : `INDISPONIBLE (${diag.error || 'erreur'})`;
      setIdbLabel(idbState);

      if (showBanner) {
        const elapsed = Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
        );
        const onlineText =
          typeof navigator !== 'undefined' && navigator.onLine ? 'En ligne' : 'Hors-ligne';
        setTestResult(
          `Contrôle local terminé en ${elapsed} ms · Réseau navigateur : ${onlineText} · IndexedDB : ${
            diag.available ? 'OK' : 'KO'
          } (${diag.readLatencyMs} ms) · SW : ${swState}`
        );
      }
    } finally {
      if (showBanner) setTestRunning(false);
    }
  };

  useEffect(() => {
    runRealSystemCheck(false);
  }, [favoritesCount]);

  const proxyStatusLabel = isOffline
    ? 'SUSPENDUE (HORS-LIGNE)'
    : liveState?.connectionStatus === 'operational'
    ? `OPÉRATIONNELLE (HTTP ${liveState.lastResponseStatus ?? 200})`
    : liveState?.connectionStatus === 'rate_limited'
    ? 'LIMITÉE (HTTP 429)'
    : liveState?.connectionStatus === 'proxy_error'
    ? `ERREUR PROXY (${liveState.lastResponseStatus ?? 'ERR'})`
    : liveState?.connectionStatus === 'unavailable'
    ? 'GDELT INDISPONIBLE'
    : 'PRÊTE (/api/gdelt)';

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-4 space-y-4 pb-28 pt-2">
      {/* 1. App Identity Header */}
      <section className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-primary font-mono text-[11px] font-semibold tracking-wider uppercase border border-surface-container-high">
            <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
            v2.0.0 · Cloudflare Pages & Node.js
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-mono text-[11px] border border-surface-container-high">
            <span className="material-symbols-outlined text-[13px] text-tertiary">lock</span>
            Empreintes SHA-256 FIPS 180-4
          </span>
        </div>

        <div className="flex flex-col">
          <h1 className="font-['Newsreader'] text-xl sm:text-2xl text-on-surface font-semibold tracking-tight">
            À Propos & Méthodologie
          </h1>
          <p className="font-['Source_Serif_4'] text-xs sm:text-[13px] text-on-surface-variant mt-0.5">
            NewsScope v2.0.0 • Agrégation GDELT DOC 2.0, séparation stricte de provenance et persistance locale IndexedDB.
          </p>
        </div>

        {/* Architectural Summary Card */}
        <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col gap-2 shadow-sm border border-surface-container-high">
          <div className="flex items-center justify-between">
            <span className="font-['Geist'] text-[11px] uppercase tracking-widest text-secondary font-bold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[15px] text-secondary">
                verified
              </span>
              Principes d'Architecture
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface-container-high text-primary font-bold border border-surface-container-high">
              Cloudflare Pages Free Tier
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="flex flex-col items-center justify-center p-2 rounded bg-surface-container text-center border border-surface-container-high">
              <span className="font-['Geist'] text-xs text-on-surface font-bold uppercase">
                Zéro Tracking
              </span>
              <span className="font-mono text-[10px] text-on-surface-variant mt-0.5">0 cookies tiers</span>
            </div>
            <div className="flex flex-col items-center justify-center p-2 rounded bg-surface-container text-center border border-surface-container-high">
              <span className="font-['Geist'] text-xs text-on-surface font-bold uppercase">
                Stockage Local
              </span>
              <span className="font-mono text-[10px] text-on-surface-variant mt-0.5">IndexedDB v2</span>
            </div>
            <div className="flex flex-col items-center justify-center p-2 rounded bg-surface-container text-center border border-surface-container-high">
              <span className="font-['Geist'] text-xs text-on-surface font-bold uppercase">
                Provenance Stricte
              </span>
              <span className="font-mono text-[10px] text-on-surface-variant mt-0.5">Live / Archive / Démo</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Ingestion GDELT DOC 2.0 */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">hub</span>
          <h2 className="font-['Newsreader'] text-lg sm:text-xl text-on-surface font-medium">
            Ingestion GDELT DOC 2.0
          </h2>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-surface-container-low flex flex-col gap-3 shadow-sm border border-surface-container-high">
          <p className="font-['Source_Serif_4'] text-xs sm:text-[13px] text-on-surface-variant leading-relaxed">
            NewsScope interroge le point de terminaison public du{' '}
            <strong className="text-on-surface font-semibold">
              GDELT Global Online News Graph (DOC 2.0)
            </strong>{' '}
            via le relais stateless <code className="font-mono text-primary">/api/gdelt</code>{' '}
            afin de contourner les blocages CORS navigateur tout en appliquant un cooldown minimal de 5 secondes.
          </p>

          <div className="p-2.5 rounded-lg bg-surface-container-lowest font-mono text-[11px] text-primary flex flex-col gap-1 overflow-x-auto border border-surface-container-high">
            <div className="text-on-surface-variant flex items-center justify-between text-[10px]">
              <span>ENDPOINT PROXY VALIDÉ</span>
              <span className="text-secondary">GET JSON</span>
            </div>
            <code className="text-on-surface select-all leading-relaxed">
              /api/gdelt?query=(domainis:reuters.com OR domainis:bloomberg.com OR domainis:afp.com)&mode=artlist&maxrecords=25&format=json
            </code>
          </div>
        </div>
      </section>

      {/* 3. Architecture Pipeline */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-tertiary text-[20px]">
            architecture
          </span>
          <h2 className="font-['Newsreader'] text-lg sm:text-xl text-on-surface font-medium">
            Pipeline d'Exécution & Déploiement
          </h2>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-surface-container-low flex flex-col gap-3 shadow-sm border border-surface-container-high">
          <div className="flex flex-col gap-2 p-3 rounded-lg bg-surface-container-lowest font-mono text-xs border border-surface-container-high">
            <div className="flex items-center gap-2.5 p-2 rounded bg-surface-container border border-surface-container-high">
              <span className="material-symbols-outlined text-primary text-[18px]">
                phone_android
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-on-surface font-semibold">1. Client PWA (React 19)</span>
                <span className="text-on-surface-variant text-[10px]">
                  Cache statique Service Worker + assainissement URL
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-surface-container border border-surface-container-high">
              <span className="material-symbols-outlined text-secondary text-[18px]">database</span>
              <div className="flex flex-col min-w-0">
                <span className="text-on-surface font-semibold">
                  2. IndexedDB (NewsScope_v1, schéma v2)
                </span>
                <span className="text-on-surface-variant text-[10px]">
                  Cache 24h (250 max), archives pérennes, favoris isolés & préréglages
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-surface-container border border-surface-container-high">
              <span className="material-symbols-outlined text-tertiary text-[18px]">alt_route</span>
              <div className="flex flex-col min-w-0">
                <span className="text-on-surface font-semibold">
                  3. Proxy CORS /api/gdelt
                </span>
                <span className="text-on-surface-variant text-[10px]">
                  Cloudflare Pages Function <code>functions/api/gdelt.ts</code> ou Express <code>server.ts</code>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-surface-container border border-surface-container-high">
              <span className="material-symbols-outlined text-success text-[18px]">public</span>
              <div className="flex flex-col min-w-0">
                <span className="text-on-surface font-semibold">4. API GDELT DOC 2.0</span>
                <span className="text-on-surface-variant text-[10px]">
                  api.gdeltproject.org/api/v2/doc/doc (sans clé payante)
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Real Runtime System Diagnostics */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[20px]">
              terminal
            </span>
            <h2 className="font-['Newsreader'] text-lg sm:text-xl text-on-surface font-medium">
              Diagnostic Système Réel
            </h2>
          </div>
          <button
            onClick={() => runRealSystemCheck(true)}
            disabled={testRunning}
            className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high font-mono text-xs text-primary flex items-center gap-1 transition-colors border border-surface-container-high"
          >
            <span className={`material-symbols-outlined text-[14px] ${testRunning ? 'animate-spin' : ''}`}>
              {testRunning ? 'sync' : 'play_arrow'}
            </span>
            <span>{testRunning ? 'CONTRÔLE...' : 'VÉRIFIER STOCKAGE & SW'}</span>
          </button>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-surface-container-low flex flex-col gap-2 shadow-sm border border-surface-container-high">
          {testResult && (
            <div className="p-2 rounded bg-surface-container-lowest text-primary font-mono text-xs border border-primary-container/40 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              <span>{testResult}</span>
            </div>
          )}

          <div className="flex items-center justify-between py-1.5 border-b border-surface-container-high/50">
            <span className="font-['Geist'] text-xs text-on-surface">Service Worker PWA</span>
            <span className="font-mono text-xs text-on-surface-variant">{swActiveLabel}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 border-b border-surface-container-high/50">
            <span className="font-['Geist'] text-xs text-on-surface">Banque IndexedDB Locale</span>
            <span className="font-mono text-xs text-on-surface-variant">{idbLabel}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 border-b border-surface-container-high/50">
            <span className="font-['Geist'] text-xs text-on-surface">Passerelle /api/gdelt</span>
            <span className="font-mono text-xs text-primary font-semibold">
              {proxyStatusLabel}
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5">
            <span className="font-['Geist'] text-xs text-on-surface">Pile Logicielle</span>
            <span className="font-mono text-xs text-on-surface-variant">
              React 19 • TypeScript • Vite 8 • Tailwind v4
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-surface-container-high/60">
            <button
              onClick={exportAuditReportMarkdown}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-primary-container text-on-primary-container font-['Geist'] text-xs font-bold flex items-center justify-center gap-2 shadow hover:bg-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[17px]">download</span>
              <span>Exporter Fiche Architecture (MD)</span>
            </button>
            <button
              onClick={onOpenAuditModal}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-['Geist'] text-xs font-semibold flex items-center justify-center gap-2 transition-colors border border-surface-container-high"
            >
              <span className="material-symbols-outlined text-[17px]">menu_book</span>
              <span>Spécification & Conformité</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5. Disclaimer */}
      <section className="p-3.5 rounded-xl bg-surface-container-lowest flex flex-col gap-1.5 text-on-surface-variant font-['Source_Serif_4'] text-xs border border-surface-container-high">
        <div className="flex items-center gap-1.5 text-on-surface font-['Geist'] font-semibold">
          <span className="material-symbols-outlined text-[16px] text-secondary">info</span>
          <span>Avis de non-responsabilité éditoriale</span>
        </div>
        <p className="leading-relaxed">
          NewsScope est un outil open-source de veille et de suivi de provenance. Les dépêches, marques et extraits restent la propriété exclusive de leurs éditeurs (Reuters, Bloomberg L.P., AFP).
        </p>
        <div className="flex items-center justify-between pt-2 border-t border-surface-container-high/50 font-mono text-[10px] text-outline">
          <span>Licence Apache-2.0</span>
          <span>NewsScope v2.0.0</span>
        </div>
      </section>
    </div>
  );
};
