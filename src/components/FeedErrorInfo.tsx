import React, { useEffect, useState } from 'react';
import type { FeedError, FeedFailure } from '../types';
import { isTemporary } from '../services/newsError';

const clock = (d: Date, seconds = false) =>
  d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) });

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return min > 0 ? `${min} min ${String(sec).padStart(2, '0')} s` : `${sec} s`;
}

/** Compte à rebours jusqu'au prochain essai automatique (non annoncé chaque seconde aux lecteurs d'écran) */
const Countdown: React.FC<{ until: Date }> = ({ until }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return <span className="tabular-nums">{formatRemaining(until.getTime() - now)}</span>;
};

/** Quand le problème peut-il être réglé ? Jamais de durée inventée : seul le prochain essai est chiffré. */
export const FeedErrorOutlook: React.FC<{ error: FeedError; nextRetryAt: Date | null; isLoading: boolean }> = ({
  error,
  nextRetryAt,
  isLoading,
}) => {
  if (!isTemporary(error)) {
    return (
      <>
        Cela ne se réglera pas en attendant ni en réessayant : le responsable du site doit corriger son installation.
      </>
    );
  }
  return (
    <>
      {error.kind === 'network'
        ? 'Le flux se rechargera dès que la connexion sera rétablie.'
        : 'Problème en principe passager, mais NewsScope ne peut pas savoir combien de temps il va durer.'}{' '}
      {isLoading ? (
        'Nouvel essai en cours…'
      ) : nextRetryAt ? (
        <>
          Prochain essai automatique dans <Countdown until={nextRetryAt} />.
        </>
      ) : null}
    </>
  );
};

/** Explication complète affichée quand aucun article n'est disponible */
export const FeedErrorInfo: React.FC<{
  error: FeedError;
  failure: FeedFailure | null;
  nextRetryAt: Date | null;
  isLoading: boolean;
}> = ({ error, failure, nextRetryAt, isLoading }) => (
  <div className="w-full max-w-md flex flex-col gap-3 font-sans text-sm text-on-surface-variant leading-relaxed">
    <p>{error.explanation}</p>
    <div className="px-4 py-3 rounded-xl bg-surface-container border border-surface-container-high text-left">
      <p className="font-semibold text-on-surface">Quand est-ce que ça remarchera ?</p>
      <p>
        <FeedErrorOutlook error={error} nextRetryAt={nextRetryAt} isLoading={isLoading} />
      </p>
    </div>
    {failure && (
      <p className="text-xs">
        {failure.attempts > 1
          ? `${failure.attempts} essais sans succès depuis ${clock(failure.since)} · dernier à ${clock(failure.lastAt, true)}`
          : `Essai sans succès à ${clock(failure.lastAt, true)}`}
      </p>
    )}
    <details className="text-left text-xs">
      <summary className="cursor-pointer text-center font-medium text-on-surface underline underline-offset-2">Détails techniques</summary>
      <p className="mt-2 break-words">{error.technical}</p>
      {error.sources.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {error.sources.map((s) => (
            <li key={s.id} className="flex justify-between gap-3">
              <span className="shrink-0">{s.name}</span>
              <span className="text-right text-danger">{s.error ?? 'indisponible'}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  </div>
);
