import React, { useEffect, useState } from 'react';
import { LiveFetchState } from '../types';
import { getStorageDiagnostics } from '../utils/indexedDB';
import { exportAuditReportMarkdown } from '../utils/storage';
import { buildGdeltQueryUrl } from '../services/gdeltService';
import { createDefaultFilters } from '../utils/filterDefaults';
import { APP_VERSION, Section } from './ui';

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
  const [swActiveLabel, setSwActiveLabel] = useState('Vérification…');
  const [idbLabel, setIdbLabel] = useState('Vérification…');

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
        ? 'Actif'
        : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? 'Non enregistré'
        : 'Non pris en charge';
      setSwActiveLabel(swState);

      const idbState = diag.available
        ? `OK · ${diag.favoritesCount} favori(s), ${diag.archivedCount} archive(s), ${diag.cachedCount} en cache`
        : `Indisponible (${diag.error || 'erreur'})`;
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

  type Tone = 'ok' | 'warn' | 'error' | 'idle';
  const proxy: { label: string; tone: Tone } = isOffline
    ? { label: 'Suspendue (hors-ligne)', tone: 'warn' }
    : liveState?.connectionStatus === 'operational'
    ? { label: `Opérationnelle (HTTP ${liveState.lastResponseStatus ?? 200})`, tone: 'ok' }
    : liveState?.connectionStatus === 'rate_limited'
    ? { label: 'Limitée (HTTP 429)', tone: 'warn' }
    : liveState?.connectionStatus === 'proxy_error'
    ? { label: `Erreur proxy (${liveState.lastResponseStatus ?? 'ERR'})`, tone: 'error' }
    : liveState?.connectionStatus === 'unavailable'
    ? { label: 'GDELT indisponible', tone: 'error' }
    : { label: 'Prête', tone: 'idle' };

  const toneOf = (label: string): Tone =>
    label.startsWith('Vérification') ? 'idle' : /^(OK|Actif)/.test(label) ? 'ok' : /Indisponible|Non pris/.test(label) ? 'error' : 'warn';
  const TONE_DOT: Record<Tone, string> = {
    ok: 'bg-success',
    warn: 'bg-warning',
    error: 'bg-danger',
    idle: 'bg-outline',
  };

  const sampleQuery = buildGdeltQueryUrl(createDefaultFilters(), true);

  const principles = [
    { icon: 'cookie_off', title: 'Aucun traçage', text: 'Ni cookie, ni compte, ni statistiques d’usage.' },
    { icon: 'smartphone', title: 'Tout reste ici', text: 'Favoris, archives et cache vivent sur cet appareil.' },
    { icon: 'verified', title: 'Provenance claire', text: 'Agence, presse, rediffusion ou démo : toujours indiqué.' },
    { icon: 'link_off', title: 'Liens assainis', text: 'Les paramètres de pistage sont retirés des URL.' },
  ];

  const pipeline = [
    { icon: 'phone_android', title: 'Application PWA', text: 'React 19, installable, fonctionne hors-ligne.' },
    { icon: 'database', title: 'Stockage IndexedDB', text: 'Cache 24 h (250 max), archives, favoris, préréglages.' },
    { icon: 'alt_route', title: 'Relais /api/gdelt', text: 'Cloudflare Pages Function ou serveur Node : CORS, cache 60 s, file d’attente.' },
    { icon: 'public', title: 'GDELT DOC 2.0', text: 'API publique et gratuite, mise à jour toutes les 15 min.' },
  ];

  const diagnostics: { label: string; value: string; tone: Tone }[] = [
    { label: 'Service Worker', value: swActiveLabel, tone: toneOf(swActiveLabel) },
    { label: 'Stockage local', value: idbLabel, tone: toneOf(idbLabel) },
    { label: 'Passerelle GDELT', value: proxy.label, tone: proxy.tone },
  ];

  return (
    <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-6 gap-4 pb-28 pt-1">
      {/* Présentation */}
      <header className="flex flex-col gap-3 py-2">
        <span
          aria-hidden="true"
          className="w-12 h-12 rounded-xl bg-on-surface text-surface flex items-center justify-center font-display text-2xl font-bold"
        >
          N
        </span>
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-on-surface">
            À propos de NewsScope
          </h1>
          <p className="mt-2 font-serif text-lg leading-relaxed text-on-surface-variant">
            Un lecteur de dépêches qui interroge GDELT, la base ouverte de l’actualité mondiale, et indique pour
            chaque article d’où il vient, sans pistage et avec vos données conservées sur votre appareil.
          </p>
        </div>
        <p className="font-sans text-xs text-outline">Version {APP_VERSION} · Licence Apache-2.0</p>
      </header>

      {/* Principes */}
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {principles.map((p) => (
          <li
            key={p.title}
            className="flex gap-3 p-4 rounded-2xl bg-surface-container-low border border-surface-container-high light:shadow-sm"
          >
            <span className="w-10 h-10 shrink-0 rounded-xl bg-primary-container/15 text-primary flex items-center justify-center">
              <span aria-hidden="true" className="material-symbols-outlined text-[22px]">
                {p.icon}
              </span>
            </span>
            <div className="min-w-0">
              <p className="font-sans text-sm font-semibold text-on-surface">{p.title}</p>
              <p className="font-sans text-sm text-on-surface-variant">{p.text}</p>
            </div>
          </li>
        ))}
      </ul>

      {/* Fonctionnement */}
      <Section
        title="Comment ça marche"
        description="Le navigateur ne peut pas appeler GDELT directement (CORS) : un petit relais sans état transmet la requête."
      >
        <ol className="flex flex-col">
          {pipeline.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className="w-9 h-9 shrink-0 rounded-full bg-surface-container-high text-on-surface flex items-center justify-center">
                  <span aria-hidden="true" className="material-symbols-outlined text-[19px]">
                    {step.icon}
                  </span>
                </span>
                {i < pipeline.length - 1 && <span aria-hidden="true" className="w-px flex-1 min-h-4 bg-surface-container-highest" />}
              </div>
              <div className="pb-4 pt-1.5 min-w-0">
                <p className="font-sans text-sm font-semibold text-on-surface">{step.title}</p>
                <p className="font-sans text-sm text-on-surface-variant">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <details className="group rounded-xl border border-surface-container-high">
          <summary className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer font-sans text-sm text-on-surface-variant hover:text-on-surface">
            Exemple de requête (réglages par défaut)
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] transition-transform group-open:rotate-180">
              expand_more
            </span>
          </summary>
          <code className="block mx-3 mb-3 p-3 rounded-lg bg-surface-container-lowest font-mono text-xs leading-relaxed text-on-surface break-all select-all">
            GET {sampleQuery}
          </code>
        </details>
      </Section>

      {/* Diagnostic */}
      <Section
        title="État de l’application"
        description="Contrôles réels exécutés dans ce navigateur."
        action={
          <button
            type="button"
            onClick={() => runRealSystemCheck(true)}
            disabled={testRunning}
            className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high font-sans text-sm font-medium text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-60"
          >
            <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${testRunning ? 'animate-spin' : ''}`}>
              {testRunning ? 'progress_activity' : 'play_arrow'}
            </span>
            {testRunning ? 'Contrôle…' : 'Vérifier'}
          </button>
        }
      >
        <dl className="flex flex-col divide-y divide-surface-container-high">
          {diagnostics.map((d) => (
            <div key={d.label} className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
              <dt className="font-sans text-sm text-on-surface-variant">{d.label}</dt>
              <dd className="flex items-center gap-2 font-sans text-sm text-on-surface text-right">
                <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${TONE_DOT[d.tone]}`} />
                {d.value}
              </dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-sans text-sm text-on-surface-variant">Technologies</dt>
            <dd className="font-sans text-sm text-on-surface text-right">React 19 · TypeScript · Vite · Tailwind v4</dd>
          </div>
        </dl>
        {testResult && (
          <p role="status" className="font-sans text-xs text-on-surface-variant">
            {testResult}
          </p>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={onOpenAuditModal}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              menu_book
            </span>
            Spécification & conformité
          </button>
          <button
            type="button"
            onClick={exportAuditReportMarkdown}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-surface-container-high font-sans text-sm font-medium text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              download
            </span>
            Exporter la fiche d’architecture (MD)
          </button>
        </div>
      </Section>

      {/* Mentions */}
      <p className="px-1 font-sans text-xs leading-relaxed text-outline">
        NewsScope est un outil open-source de veille. Il n’affiche que les métadonnées publiques indexées par GDELT
        (titre, date, domaine, image) et renvoie vers l’article original, sans contourner de paywall (directive UE
        2019/790). Les dépêches, marques et images restent la propriété de leurs éditeurs.
      </p>
    </div>
  );
};
