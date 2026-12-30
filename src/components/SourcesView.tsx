import React, { useRef, useState } from 'react';
import { FilterState, SourceStatus } from '../types';
import { FEEDS, normalizeFeedUrl, type FeedSource } from '../../shared/feeds';
import { buildOpml, parseOpml } from '../../shared/opml';
import { previewFeed } from '../services/newsService';
import { importOpmlEntries, isKnownFeedUrl, makeCustomFeed, MAX_CUSTOM_FEEDS } from '../utils/customFeeds';
import { sourceDotClass } from '../utils/sourceStyle';
import { Section, Segmented, Switch } from './ui';

interface SourcesViewProps {
  filters: FilterState;
  onChange: (filters: FilterState) => void;
  /** État de chaque source lors de la dernière actualisation */
  statuses: SourceStatus[];
  /** Flux ajoutés par l'utilisateur */
  customFeeds: FeedSource[];
  onCustomFeedsChange: (feeds: FeedSource[]) => void;
}

type LangChoice = 'auto' | 'fr' | 'en';
type Notice = { kind: 'ok' | 'error'; text: string } | null;

const buttonClass =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-high font-sans text-xs font-medium text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-50';

function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

/** Choix des sources affichées et de la langue ; ajout de flux par lien RSS ou fichier OPML */
export const SourcesView: React.FC<SourcesViewProps> = ({
  filters,
  onChange,
  statuses,
  customFeeds,
  onCustomFeedsChange,
}) => {
  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const hidden = new Set(filters.hiddenSources);
  const [url, setUrl] = useState('');
  const [langChoice, setLangChoice] = useState<LangChoice>('auto');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const full = customFeeds.length >= MAX_CUSTOM_FEEDS;

  const addFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeFeedUrl(url);
    if (!norm) {
      setNotice({ kind: 'error', text: 'Adresse invalide : saisissez un lien http(s) public, par ex. https://exemple.fr/rss.' });
      return;
    }
    if (isKnownFeedUrl(norm, customFeeds)) {
      setNotice({ kind: 'error', text: 'Ce flux fait déjà partie de vos sources.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const data = await previewFeed(norm);
      if (isKnownFeedUrl(data.url, customFeeds)) {
        setNotice({ kind: 'error', text: 'Ce flux fait déjà partie de vos sources.' });
        return;
      }
      const lang = langChoice === 'auto' ? data.lang ?? 'fr' : langChoice;
      const feed = makeCustomFeed(data.url, data.title, lang);
      if (!feed) throw new Error('adresse refusée');
      onCustomFeedsChange([...customFeeds, feed]);
      setUrl('');
      setNotice({ kind: 'ok', text: `« ${feed.name} » ajouté (${plural(data.items.length, 'article')}).` });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'erreur inattendue';
      setNotice({ kind: 'error', text: `Impossible d’ajouter ce flux : ${reason}.` });
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('Fichier trop volumineux (2 Mo au plus).');
      const entries = parseOpml(await file.text());
      if (entries.length === 0) throw new Error('Aucun flux trouvé dans ce fichier OPML.');
      const r = importOpmlEntries(entries, customFeeds, langChoice === 'en' ? 'en' : 'fr');
      if (r.added > 0) onCustomFeedsChange(r.feeds);
      const parts = [`${r.added} flux ajouté${r.added > 1 ? 's' : ''}`];
      if (r.duplicates) parts.push(`${r.duplicates} déjà présent(s)`);
      if (r.invalid) parts.push(`${r.invalid} adresse(s) refusée(s)`);
      if (r.overLimit) parts.push(`${r.overLimit} ignoré(s) : limite de ${MAX_CUSTOM_FEEDS} flux atteinte`);
      setNotice({ kind: r.added > 0 ? 'ok' : 'error', text: `Import OPML : ${parts.join(', ')}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Fichier illisible.' });
    }
  };

  const exportOpml = () => {
    const xml = buildOpml([...FEEDS, ...customFeeds]);
    const create = globalThis.URL?.createObjectURL;
    if (!create) return;
    const href = create(new Blob([xml], { type: 'text/x-opml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = 'newsscope-sources.opml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const removeFeed = (feed: FeedSource) => {
    onCustomFeedsChange(customFeeds.filter((f) => f.id !== feed.id));
    setNotice({ kind: 'ok', text: `« ${feed.name} » retiré.` });
  };

  const switchLang = (feed: FeedSource) => {
    onCustomFeedsChange(customFeeds.map((f) => (f.id === feed.id ? { ...f, lang: f.lang === 'fr' ? 'en' : 'fr' } : f)));
  };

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
          Flux RSS publics des rédactions, et vos propres flux. Vos choix s’appliquent tout de suite et sont mémorisés
          sur cet appareil.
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

      <Section
        title="Mes flux"
        description="Ajoutez un lien RSS ou Atom (ou l’adresse d’un site qui en annonce un), ou importez un fichier OPML."
      >
        <form onSubmit={addFeed} noValidate className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="add-feed-url" className="sr-only">
            Adresse du flux RSS
          </label>
          <input
            id="add-feed-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://exemple.fr/rss.xml"
            disabled={busy || full}
            className="w-full sm:flex-1 min-w-0 h-10 shrink-0 px-3 rounded-lg bg-surface-container border border-surface-container-high text-on-surface placeholder:text-outline font-sans text-sm focus:outline-none focus:border-primary-container transition-colors"
          />
          <button
            type="submit"
            disabled={busy || full || !url.trim()}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-primary-container text-on-primary-container font-sans text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              {busy ? 'progress_activity' : 'add'}
            </span>
            {busy ? 'Vérification…' : 'Ajouter'}
          </button>
        </form>

        <div className="flex flex-col gap-1.5">
          <span className="font-sans text-xs text-on-surface-variant">Langue des flux ajoutés</span>
          <Segmented
            label="Langue des flux ajoutés"
            role="radiogroup"
            value={langChoice}
            onChange={setLangChoice}
            options={[
              { id: 'auto', label: 'Automatique', title: 'D’après le flux ; français s’il ne l’indique pas' },
              { id: 'fr', label: 'Français' },
              { id: 'en', label: 'Anglais' },
            ]}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={full} onClick={() => fileRef.current?.click()}>
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              upload_file
            </span>
            Importer un fichier OPML
          </button>
          <button type="button" className={buttonClass} onClick={exportOpml}>
            <span aria-hidden="true" className="material-symbols-outlined text-[17px]">
              download
            </span>
            Exporter en OPML
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".opml,.xml,text/x-opml,text/xml,application/xml"
            className="hidden"
            aria-label="Fichier OPML à importer"
            data-testid="opml-input"
            onChange={importFile}
          />
        </div>

        <p
          role="status"
          aria-live="polite"
          className={`font-sans text-sm ${notice?.kind === 'error' ? 'text-danger' : 'text-success'} ${notice ? '' : 'sr-only'}`}
        >
          {notice?.text ?? ''}
        </p>

        {full && (
          <p className="font-sans text-xs text-warning">
            Limite de {MAX_CUSTOM_FEEDS} flux personnels atteinte : retirez-en un pour en ajouter un autre.
          </p>
        )}

        {customFeeds.length === 0 ? (
          <p className="font-sans text-sm text-on-surface-variant">Aucun flux personnel pour l’instant.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-surface-container-high" aria-label="Mes flux">
            {customFeeds.map((f) => {
              const st = statusById.get(f.id);
              return (
                <li key={f.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-sans text-sm font-medium text-on-surface">
                      <span aria-hidden="true" className={`w-2 h-2 shrink-0 rounded-full ${sourceDotClass(f.id)}`} />
                      <span className="truncate">{f.name}</span>
                    </p>
                    <p
                      className={`font-sans text-xs truncate ${st && !st.ok ? 'text-warning' : 'text-on-surface-variant'}`}
                      title={f.url}
                    >
                      {f.site}
                      {st ? (st.ok ? ` · ${st.count} article(s)` : ` · indisponible (${st.error ?? 'erreur'})`) : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => switchLang(f)}
                      title="Changer la langue de ce flux"
                      aria-label={`Langue de ${f.name} : ${f.lang === 'fr' ? 'français' : 'anglais'}. Changer`}
                      className="h-7 px-2 rounded-md border border-surface-container-high font-mono text-[11px] uppercase text-on-surface-variant hover:bg-surface-container-high"
                    >
                      {f.lang}
                    </button>
                    <Switch checked={!hidden.has(f.id)} onChange={() => toggle(f.id)} label={`Afficher ${f.name}`} />
                    <button
                      type="button"
                      onClick={() => removeFeed(f)}
                      aria-label={`Retirer ${f.name}`}
                      title="Retirer ce flux"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md text-on-surface-variant hover:text-danger hover:bg-danger/10"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                        delete
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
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
