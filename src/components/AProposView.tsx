import React from 'react';
import { APP_VERSION, Section } from './ui';

const principles = [
  { icon: 'rss_feed', title: 'Sources ouvertes', text: 'Flux RSS publics des rédactions, et les vôtres (lien RSS ou OPML), lus toutes les 10 minutes au plus.' },
  { icon: 'cookie_off', title: 'Aucun traçage', text: 'Ni cookie, ni compte, ni statistiques d’usage.' },
  { icon: 'smartphone', title: 'Tout reste ici', text: 'Favoris, archives et cache vivent sur cet appareil.' },
  { icon: 'open_in_new', title: 'Article à la source', text: 'Titre et chapô ici, article complet sur le site du journal.' },
];

const pipeline = [
  { icon: 'public', title: 'Flux RSS des rédactions', text: 'Le Monde, franceinfo, BBC, The Guardian…' },
  { icon: 'cloud', title: 'Worker Cloudflare /api/news et /api/feed', text: 'Lit les flux en parallèle, fusionne, garde le résultat 10 min en cache.' },
  { icon: 'phone_android', title: 'Application', text: 'Affiche, filtre et garde vos favoris hors-ligne (IndexedDB).' },
];

export const AProposView: React.FC = () => (
  <div className="flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-6 gap-4 pb-28 pt-1">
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
          Un lecteur d’actualités qui rassemble les flux RSS des grandes rédactions françaises et internationales, sans
          pistage, avec vos favoris conservés sur votre appareil.
        </p>
      </div>
      <p className="font-sans text-xs text-outline">Version {APP_VERSION} · Licence Apache-2.0</p>
    </header>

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

    <Section title="Comment ça marche">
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
    </Section>

    <p className="px-1 font-sans text-xs leading-relaxed text-outline">
      NewsScope n’affiche que ce que les rédactions publient dans leurs flux RSS (titre, chapô, date, image) et renvoie
      vers l’article original, sans contourner de paywall. Les articles, marques et images restent la propriété de
      leurs éditeurs.
    </p>
  </div>
);
