import React, { useEffect, useMemo, useState } from 'react';
import { DataSourceMode, Dispatch, LiveFetchState } from '../types';
import { getStorageDiagnostics } from '../utils/indexedDB';

interface NetworkDiagnosticDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  favoritesCount: number;
  cachedCount?: number;
  archivedCount?: number;
  liveState?: LiveFetchState;
  isOffline?: boolean;
  dataMode?: DataSourceMode;
  dispatches?: Dispatch[];
}

interface ProbeResult {
  status: number | null;
  ok: boolean;
  latencyMs: number;
  proxyEngine: string | null;
  cacheStatus: string | null;
  articleCount: number | null;
  error: string | null;
  testedAt: string;
}

export const NetworkDiagnosticDrawer: React.FC<NetworkDiagnosticDrawerProps> = ({
  isOpen,
  onClose,
  favoritesCount,
  cachedCount = 0,
  archivedCount = 0,
  liveState,
  isOffline = false,
  dataMode = 'live',
  dispatches = [],
}) => {
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<ProbeResult | null>(null);
  const [swStatus, setSwStatus] = useState<string>('Vérification...');
  const [idbDiag, setIdbDiag] = useState<{
    available: boolean;
    readLatencyMs: number;
    quotaMb: number | null;
    usageMb: number | null;
    error: string | null;
  } | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<Array<{ time: string; text: string; tone: string }>>([]);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const nowTime = new Date().toLocaleTimeString('fr-FR');
    const initialLogs: Array<{ time: string; text: string; tone: string }> = [
      {
        time: nowTime,
        text: `Mode actif: ${dataMode.toUpperCase()} | Hors-ligne applicatif: ${
          isOffline ? 'OUI' : 'NON'
        } | navigator.onLine: ${
          typeof navigator !== 'undefined' ? String(navigator.onLine) : 'inconnu'
        }`,
        tone: 'text-primary-fixed',
      },
    ];

    if (liveState?.lastFetchTime) {
      initialLogs.push({
        time: liveState.lastFetchTime.toLocaleTimeString('fr-FR'),
        text: `Dernier appel GDELT: HTTP ${liveState.lastResponseStatus ?? 'ERR'} (${
          liveState.lastResponseTimeMs ?? '?'
        } ms) via ${liveState.isProxy ? '/api/gdelt' : 'appel direct'} — statut: ${
          liveState.connectionStatus || 'idle'
        }`,
        tone: liveState.lastError ? 'text-danger' : 'text-success',
      });
    }

    setConsoleLogs(initialLogs);

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (cancelled) return;
          if (!reg) {
            setSwStatus('Non enregistré (mode dev ou bloqué)');
          } else if (reg.active) {
            setSwStatus(`Actif (${reg.scope})`);
          } else {
            setSwStatus('En cours d’installation / attente');
          }
        })
        .catch(() => {
          if (!cancelled) setSwStatus('Indisponible');
        });
    } else {
      setSwStatus('API Service Worker non supportée');
    }

    getStorageDiagnostics().then((diag) => {
      if (cancelled) return;
      setIdbDiag({
        available: diag.available,
        readLatencyMs: diag.readLatencyMs,
        quotaMb: diag.quotaBytes ? Math.round(diag.quotaBytes / (1024 * 1024)) : null,
        usageMb: diag.usageBytes ? Number((diag.usageBytes / (1024 * 1024)).toFixed(2)) : null,
        error: diag.error,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, dataMode, isOffline, liveState]);

  const agencyStats = useMemo(() => {
    const counts = {
      reuters: dispatches.filter((d) => d.agency === 'reuters').length,
      bloomberg: dispatches.filter((d) => d.agency === 'bloomberg').length,
      afp: dispatches.filter((d) => d.agency === 'afp').length,
      other: dispatches.filter((d) => d.agency === 'other').length,
    };
    return counts;
  }, [dispatches]);

  if (!isOpen) return null;

  const appendLog = (text: string, tone = 'text-on-surface-variant') => {
    const time = new Date().toLocaleTimeString('fr-FR');
    setConsoleLogs((prev) => [...prev.slice(-7), { time, text, tone }]);
  };

  const handleRunProxyProbe = async () => {
    if (isOffline) {
      appendLog('Sonde réseau annulée : mode hors-ligne applicatif activé.', 'text-warning');
      return;
    }

    setProbing(true);
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const probeUrl =
      '/api/gdelt?query=(domainis:reuters.com)&mode=artlist&maxrecords=1&format=json';
    appendLog(`GET ${probeUrl}`, 'text-primary');

    try {
      const res = await fetch(probeUrl, { headers: { Accept: 'application/json' } });
      const latencyMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      );
      const proxyEngine = res.headers.get('x-proxy-engine');
      const cacheStatus = res.headers.get('x-cache-status');
      const ct = res.headers.get('content-type') || '';

      let articleCount: number | null = null;
      let errMsg: string | null = null;

      if (res.status === 200 && ct.toLowerCase().includes('text/html')) {
        errMsg = 'Fallback HTML SPA détecté (/api/gdelt non routé vers une fonction serveur)';
      } else {
        const text = await res.text();
        try {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed.articles)) {
            articleCount = parsed.articles.length;
          } else if (parsed.error) {
            errMsg = String(parsed.error);
          }
        } catch {
          errMsg = res.ok ? 'Réponse non-JSON reçue du proxy' : `HTTP ${res.status} (${text.slice(0, 80)})`;
        }
      }

      const result: ProbeResult = {
        status: res.status,
        ok: res.ok && !errMsg,
        latencyMs,
        proxyEngine,
        cacheStatus,
        articleCount,
        error: errMsg,
        testedAt: new Date().toLocaleTimeString('fr-FR'),
      };
      setProbeResult(result);

      appendLog(
        `Proxy /api/gdelt -> HTTP ${res.status} en ${latencyMs} ms` +
          (proxyEngine ? ` [${proxyEngine}]` : '') +
          (cacheStatus ? ` [cache:${cacheStatus}]` : '') +
          (errMsg ? ` — ${errMsg}` : ` — ${articleCount ?? 0} article(s)`),
        result.ok ? 'text-success' : 'text-danger'
      );
    } catch (err: any) {
      const latencyMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      );
      const errMsg = err?.message || 'Échec réseau';
      setProbeResult({
        status: null,
        ok: false,
        latencyMs,
        proxyEngine: null,
        cacheStatus: null,
        articleCount: null,
        error: errMsg,
        testedAt: new Date().toLocaleTimeString('fr-FR'),
      });
      appendLog(`Erreur sonde /api/gdelt (${latencyMs} ms): ${errMsg}`, 'text-danger');
    } finally {
      setProbing(false);
    }
  };

  const onlineStatus = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/75 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        className="relative w-full max-w-2xl mx-auto max-h-[88vh] overflow-y-auto bg-surface-container-low rounded-t-2xl border-t border-primary-container/30 shadow-2xl flex flex-col z-10 pb-safe font-['Geist'] text-xs text-on-surface"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-20 flex flex-col bg-surface-container-low/95 backdrop-blur-md px-4 pt-3 pb-2.5 border-b border-surface-container-high">
          <div
            onClick={onClose}
            className="w-12 h-1.5 bg-outline-variant/60 rounded-full mx-auto mb-3 cursor-pointer hover:bg-outline transition-colors"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary-container/15 flex items-center justify-center shrink-0 text-primary-container">
                <span className="material-symbols-outlined text-[20px]">hub</span>
              </div>
              <div className="flex flex-col min-w-0">
                <h3 className="font-['Newsreader'] text-base sm:text-lg font-bold text-on-surface truncate leading-tight">
                  Diagnostic Réseau & Stockage
                </h3>
                <span className="font-mono text-[10px] uppercase font-bold text-primary tracking-wider">
                  Mesures réelles navigateur / proxy / GDELT
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleRunProxyProbe}
                disabled={probing || isOffline}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-mono text-[11px] font-semibold transition-colors border border-surface-container-high disabled:opacity-40"
              >
                <span
                  className={`material-symbols-outlined text-[15px] ${
                    probing ? 'animate-spin' : ''
                  }`}
                >
                  refresh
                </span>
                <span>{probing ? 'Test...' : 'Tester /api/gdelt'}</span>
              </button>
              <button
                onClick={onClose}
                aria-label="Fermer le diagnostic"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="px-4 py-3 flex flex-col space-y-3.5">
          {/* Architecture Summary */}
          <div className="p-3 rounded-xl bg-surface-container border border-surface-container-high flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-primary font-mono text-xs font-semibold flex-wrap gap-1">
              <span>RELAIS PROXY /api/gdelt (CLOUDFLARE PAGES / EXPRESS)</span>
              <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] text-on-surface font-bold">
                {liveState?.lastResponseTimeMs !== null && liveState?.lastResponseTimeMs !== undefined
                  ? `Dernier appel : ${liveState.lastResponseTimeMs} ms`
                  : 'Aucun appel récent'}
              </span>
            </div>
            <p className="font-['Source_Serif_4'] text-xs text-on-surface-variant leading-snug">
              Les requêtes GDELT passent par <code className="text-primary">/api/gdelt</code>{' '}
              (<code className="text-on-surface">functions/api/gdelt.ts</code> sur Cloudflare Pages
              ou <code className="text-on-surface">server.ts</code> sous Node.js). Les erreurs amont
              (HTTP 429, 502, 504) sont propagées sans masquage.
            </p>
          </div>

          {/* 4 Real Runtime Probes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Probe 1: Browser Network */}
            <div className="p-2.5 rounded-lg bg-surface-container border border-surface-container-high flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface">Connectivité Navigateur</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                    isOffline
                      ? 'bg-warning/20 text-warning'
                      : onlineStatus
                      ? 'bg-success/20 text-success'
                      : 'bg-danger/20 text-danger'
                  }`}
                >
                  {isOffline ? 'MODE OFF-GRID' : onlineStatus ? 'EN LIGNE' : 'DÉCONNECTÉ'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-on-surface-variant">
                navigator.onLine : {String(onlineStatus)} · Mode : {dataMode}
              </div>
            </div>

            {/* Probe 2: Proxy /api/gdelt */}
            <div className="p-2.5 rounded-lg bg-surface-container border border-surface-container-high flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface">Proxy /api/gdelt</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                    probeResult
                      ? probeResult.ok
                        ? 'bg-success/20 text-success'
                        : 'bg-danger/20 text-danger'
                      : liveState?.lastResponseStatus === 200
                      ? 'bg-success/20 text-success'
                      : liveState?.lastResponseStatus
                      ? 'bg-danger/20 text-danger'
                      : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {probeResult
                    ? `HTTP ${probeResult.status ?? 'ERR'}`
                    : liveState?.lastResponseStatus
                    ? `HTTP ${liveState.lastResponseStatus}`
                    : 'NON TESTÉ'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-on-surface-variant truncate">
                {probeResult
                  ? `${probeResult.latencyMs} ms · ${probeResult.proxyEngine || 'proxy local'}`
                  : liveState?.lastError
                  ? liveState.lastError
                  : 'Cliquez sur "Tester /api/gdelt" pour sonder'}
              </div>
            </div>

            {/* Probe 3: Service Worker */}
            <div className="p-2.5 rounded-lg bg-surface-container border border-surface-container-high flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface">Service Worker PWA</span>
                <span className="px-1.5 py-0.2 rounded bg-surface-container-high text-on-surface font-mono text-[10px]">
                  sw.js v2
                </span>
              </div>
              <div className="font-mono text-[11px] text-on-surface-variant truncate">{swStatus}</div>
            </div>

            {/* Probe 4: IndexedDB */}
            <div className="p-2.5 rounded-lg bg-surface-container border border-surface-container-high flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface">IndexedDB Locale</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                    idbDiag?.available
                      ? 'bg-success/20 text-success'
                      : 'bg-danger/20 text-danger'
                  }`}
                >
                  {idbDiag?.available ? 'DISPONIBLE' : idbDiag ? 'INDISP.' : '...'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-on-surface-variant">
                {idbDiag
                  ? `${idbDiag.readLatencyMs} ms · ${favoritesCount} fav · ${archivedCount} arch · ${cachedCount} cache`
                  : 'Mesure en cours...'}
                {idbDiag?.quotaMb ? ` · ${idbDiag.usageMb ?? 0}/${idbDiag.quotaMb} Mo` : ''}
              </div>
            </div>
          </div>

          {/* Live Articles Distribution (Real data only) */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] text-on-surface-variant uppercase tracking-wider font-semibold">
              Répartition réelle des dépêches GDELT chargées en session ({dispatches.length})
            </span>
            <div className="rounded-lg bg-surface-container-lowest border border-surface-container-high divide-y divide-surface-container-high/60 font-mono text-[11px]">
              {[
                { label: 'reuters.com', count: agencyStats.reuters, color: 'bg-secondary-container' },
                { label: 'bloomberg.com', count: agencyStats.bloomberg, color: 'bg-tertiary-container' },
                { label: 'afp.com', count: agencyStats.afp, color: 'bg-primary-container' },
                { label: 'sources tierces (other)', count: agencyStats.other, color: 'bg-outline' },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between p-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${row.color}`} />
                    <span className="text-on-surface font-semibold">{row.label}</span>
                  </div>
                  <span className="text-on-surface-variant">
                    {row.count} article(s)
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Real Diagnostic Console */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] text-on-surface-variant uppercase tracking-wider font-semibold">
              Journal d'exécution session
            </span>
            <div className="bg-black/90 rounded-lg p-2.5 border border-surface-container-high font-mono text-[11px] flex flex-col gap-1 leading-snug overflow-x-auto max-h-40">
              {consoleLogs.map((log, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="text-outline shrink-0">[{log.time}]</span>
                  <span className={`${log.tone} break-all`}>{log.text}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-surface-container-high">
            <button
              onClick={handleRunProxyProbe}
              disabled={probing || isOffline}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-secondary font-semibold transition-colors border border-surface-container-high disabled:opacity-40"
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  probing ? 'animate-spin' : ''
                }`}
              >
                restart_alt
              </span>
              <span>{probing ? 'Test en cours...' : 'Tester le proxy /api/gdelt'}</span>
            </button>

            <button
              onClick={onClose}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-primary-container hover:bg-primary text-on-primary-container font-bold transition-colors shadow-sm"
            >
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              <span>Fermer</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
