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
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#171f33] text-[#8ed5ff] font-mono text-[11px] font-semibold tracking-wider uppercase border border-[#222a3d]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
            v2.0.0 · Cloudflare Pages & Node.js
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#131b2e] text-[#bdc8d1] font-mono text-[11px] border border-[#222a3d]">
            <span className="material-symbols-outlined text-[13px] text-[#e1bfff]">lock</span>
            Empreintes SHA-256 FIPS 180-4
          </span>
        </div>

        <div className="flex flex-col">
          <h1 className="font-['Newsreader'] text-xl sm:text-2xl text-[#dae2fd] font-semibold tracking-tight">
            À Propos & Méthodologie
          </h1>
          <p className="font-['Source_Serif_4'] text-xs sm:text-[13px] text-[#bdc8d1] mt-0.5">
            NewsScope v2.0.0 • Agrégation GDELT DOC 2.0, séparation stricte de provenance et persistance locale IndexedDB.
          </p>
        </div>

        {/* Architectural Summary Card */}
        <div className="p-3.5 rounded-xl bg-[#131b2e] flex flex-col gap-2 shadow-sm border border-[#222a3d]">
          <div className="flex items-center justify-between">
            <span className="font-['Geist'] text-[11px] uppercase tracking-widest text-[#ffb690] font-bold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[15px] text-[#ffb690]">
                verified
              </span>
              Principes d'Architecture
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#222a3d] text-[#8ed5ff] font-bold border border-[#222a3d]">
              Cloudflare Pages Free Tier
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="flex flex-col items-center justify-center p-2 rounded bg-[#171f33] text-center border border-[#222a3d]">
              <span className="font-['Geist'] text-xs text-[#dae2fd] font-bold uppercase">
                Zéro Tracking
              </span>
              <span className="font-mono text-[10px] text-[#bdc8d1] mt-0.5">0 cookies tiers</span>
            </div>
            <div className="flex flex-col items-center justify-center p-2 rounded bg-[#171f33] text-center border border-[#222a3d]">
              <span className="font-['Geist'] text-xs text-[#dae2fd] font-bold uppercase">
                Stockage Local
              </span>
              <span className="font-mono text-[10px] text-[#bdc8d1] mt-0.5">IndexedDB v2</span>
            </div>
            <div className="flex flex-col items-center justify-center p-2 rounded bg-[#171f33] text-center border border-[#222a3d]">
              <span className="font-['Geist'] text-xs text-[#dae2fd] font-bold uppercase">
                Provenance Stricte
              </span>
              <span className="font-mono text-[10px] text-[#bdc8d1] mt-0.5">Live / Archive / Démo</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Ingestion GDELT DOC 2.0 */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#8ed5ff] text-[20px]">hub</span>
          <h2 className="font-['Newsreader'] text-lg sm:text-xl text-[#dae2fd] font-medium">
            Ingestion GDELT DOC 2.0
          </h2>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-[#131b2e] flex flex-col gap-3 shadow-sm border border-[#222a3d]">
          <p className="font-['Source_Serif_4'] text-xs sm:text-[13px] text-[#bdc8d1] leading-relaxed">
            NewsScope interroge le point de terminaison public du{' '}
            <strong className="text-[#dae2fd] font-semibold">
              GDELT Global Online News Graph (DOC 2.0)
            </strong>{' '}
            via le relais stateless <code className="font-mono text-[#8ed5ff]">/api/gdelt</code>{' '}
            afin de contourner les blocages CORS navigateur tout en appliquant un cooldown minimal de 5 secondes.
          </p>

          <div className="p-2.5 rounded-lg bg-[#060e20] font-mono text-[11px] text-[#8ed5ff] flex flex-col gap-1 overflow-x-auto border border-[#222a3d]">
            <div className="text-[#bdc8d1] flex items-center justify-between text-[10px]">
              <span>ENDPOINT PROXY VALIDÉ</span>
              <span className="text-[#ffb690]">GET JSON</span>
            </div>
            <code className="text-[#dae2fd] select-all leading-relaxed">
              /api/gdelt?query=(domainis:reuters.com OR domainis:bloomberg.com OR domainis:afp.com)&mode=artlist&maxrecords=25&format=json
            </code>
          </div>
        </div>
      </section>

      {/* 3. Architecture Pipeline */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#e1bfff] text-[20px]">
            architecture
          </span>
          <h2 className="font-['Newsreader'] text-lg sm:text-xl text-[#dae2fd] font-medium">
            Pipeline d'Exécution & Déploiement
          </h2>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-[#131b2e] flex flex-col gap-3 shadow-sm border border-[#222a3d]">
          <div className="flex flex-col gap-2 p-3 rounded-lg bg-[#060e20] font-mono text-xs border border-[#222a3d]">
            <div className="flex items-center gap-2.5 p-2 rounded bg-[#171f33] border border-[#222a3d]">
              <span className="material-symbols-outlined text-[#8ed5ff] text-[18px]">
                phone_android
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[#dae2fd] font-semibold">1. Client PWA (React 19)</span>
                <span className="text-[#bdc8d1] text-[10px]">
                  Cache statique Service Worker + assainissement URL
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-[#171f33] border border-[#222a3d]">
              <span className="material-symbols-outlined text-[#ffb690] text-[18px]">database</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[#dae2fd] font-semibold">
                  2. IndexedDB (NewsScope_v1, schéma v2)
                </span>
                <span className="text-[#bdc8d1] text-[10px]">
                  Cache 24h (250 max), archives pérennes, favoris isolés & préréglages
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-[#171f33] border border-[#222a3d]">
              <span className="material-symbols-outlined text-[#e1bfff] text-[18px]">alt_route</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[#dae2fd] font-semibold">
                  3. Proxy CORS /api/gdelt
                </span>
                <span className="text-[#bdc8d1] text-[10px]">
                  Cloudflare Pages Function <code>functions/api/gdelt.ts</code> ou Express <code>server.ts</code>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded bg-[#171f33] border border-[#222a3d]">
              <span className="material-symbols-outlined text-emerald-400 text-[18px]">public</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[#dae2fd] font-semibold">4. API GDELT DOC 2.0</span>
                <span className="text-[#bdc8d1] text-[10px]">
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
            <span className="material-symbols-outlined text-[#8ed5ff] text-[20px]">
              terminal
            </span>
            <h2 className="font-['Newsreader'] text-lg sm:text-xl text-[#dae2fd] font-medium">
              Diagnostic Système Réel
            </h2>
          </div>
          <button
            onClick={() => runRealSystemCheck(true)}
            disabled={testRunning}
            className="px-2.5 py-1 rounded bg-[#171f33] hover:bg-[#222a3d] font-mono text-xs text-[#8ed5ff] flex items-center gap-1 transition-colors border border-[#222a3d]"
          >
            <span className={`material-symbols-outlined text-[14px] ${testRunning ? 'animate-spin' : ''}`}>
              {testRunning ? 'sync' : 'play_arrow'}
            </span>
            <span>{testRunning ? 'CONTRÔLE...' : 'VÉRIFIER STOCKAGE & SW'}</span>
          </button>
        </div>

        <div className="p-3.5 sm:p-4 rounded-xl bg-[#131b2e] flex flex-col gap-2 shadow-sm border border-[#222a3d]">
          {testResult && (
            <div className="p-2 rounded bg-[#060e20] text-[#8ed5ff] font-mono text-xs border border-[#38bdf8]/40 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              <span>{testResult}</span>
            </div>
          )}

          <div className="flex items-center justify-between py-1.5 border-b border-[#222a3d]/50">
            <span className="font-['Geist'] text-xs text-[#dae2fd]">Service Worker PWA</span>
            <span className="font-mono text-xs text-[#bdc8d1]">{swActiveLabel}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 border-b border-[#222a3d]/50">
            <span className="font-['Geist'] text-xs text-[#dae2fd]">Banque IndexedDB Locale</span>
            <span className="font-mono text-xs text-[#bdc8d1]">{idbLabel}</span>
          </div>

          <div className="flex items-center justify-between py-1.5 border-b border-[#222a3d]/50">
            <span className="font-['Geist'] text-xs text-[#dae2fd]">Passerelle /api/gdelt</span>
            <span className="font-mono text-xs text-[#8ed5ff] font-semibold">
              {proxyStatusLabel}
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5">
            <span className="font-['Geist'] text-xs text-[#dae2fd]">Pile Logicielle</span>
            <span className="font-mono text-xs text-[#bdc8d1]">
              React 19 • TypeScript • Vite 8 • Tailwind v4
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#222a3d]/60">
            <button
              onClick={exportAuditReportMarkdown}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#38bdf8] text-[#004965] font-['Geist'] text-xs font-bold flex items-center justify-center gap-2 shadow hover:bg-[#8ed5ff] transition-colors"
            >
              <span className="material-symbols-outlined text-[17px]">download</span>
              <span>Exporter Fiche Architecture (MD)</span>
            </button>
            <button
              onClick={onOpenAuditModal}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#171f33] hover:bg-[#222a3d] text-[#dae2fd] font-['Geist'] text-xs font-semibold flex items-center justify-center gap-2 transition-colors border border-[#222a3d]"
            >
              <span className="material-symbols-outlined text-[17px]">menu_book</span>
              <span>Spécification & Conformité</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5. Disclaimer */}
      <section className="p-3.5 rounded-xl bg-[#060e20] flex flex-col gap-1.5 text-[#bdc8d1] font-['Source_Serif_4'] text-xs border border-[#222a3d]">
        <div className="flex items-center gap-1.5 text-[#dae2fd] font-['Geist'] font-semibold">
          <span className="material-symbols-outlined text-[16px] text-[#ffb690]">info</span>
          <span>Avis de non-responsabilité éditoriale</span>
        </div>
        <p className="leading-relaxed">
          NewsScope est un outil open-source de veille et de suivi de provenance. Les dépêches, marques et extraits restent la propriété exclusive de leurs éditeurs (Reuters, Bloomberg L.P., AFP).
        </p>
        <div className="flex items-center justify-between pt-2 border-t border-[#222a3d]/50 font-mono text-[10px] text-[#87929a]">
          <span>Licence Apache-2.0</span>
          <span>NewsScope v2.0.0</span>
        </div>
      </section>
    </div>
  );
};
