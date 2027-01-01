import './setupDom';
import React from 'react';
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import App from '../src/App';
import { resetDbPromiseForTests } from '../src/utils/indexedDB';

const ITEMS = [
  {
    id: 'lemonde-1',
    title: 'Le Parlement vote le budget',
    summary: 'Adoption en première lecture.',
    url: 'https://www.lemonde.fr/budget.html',
    sourceId: 'lemonde',
    sourceName: 'Le Monde',
    site: 'lemonde.fr',
    lang: 'fr',
    publishedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
  },
  {
    id: 'bbc-1',
    title: 'Storm hits the coast',
    summary: '',
    url: 'https://www.bbc.com/news/storm',
    sourceId: 'bbc',
    sourceName: 'BBC News',
    site: 'bbc.com',
    lang: 'en',
    publishedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
  },
];

function mockApi(body: unknown, status = 200) {
  const fn = (async (input: RequestInfo | URL) => {
    assert.strictEqual(String(input), '/api/news');
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  window.fetch = fn;
  globalThis.fetch = fn;
}

describe('Application NewsScope', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    cleanup();
    window.localStorage.clear();
    resetDbPromiseForTests();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('NewsScope');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });

  afterEach(() => {
    cleanup();
    window.fetch = originalFetch;
    globalThis.fetch = originalFetch;
  });

  test('affiche les articles, signale une source en panne, masque une source depuis l’onglet Sources', async () => {
    mockApi({
      fetchedAt: new Date().toISOString(),
      items: ITEMS,
      sources: [
        { id: 'lemonde', name: 'Le Monde', ok: true, count: 1 },
        { id: 'bbc', name: 'BBC News', ok: true, count: 1 },
        { id: 'rfi', name: 'RFI', ok: false, count: 0, error: 'HTTP 503' },
      ],
    });
    render(<App />);

    await screen.findByText('Le Parlement vote le budget');
    screen.getByText('Storm hits the coast');
    screen.getByText(/En direct · 2 articles/);
    screen.getByText(/Indisponible pour le moment : RFI/);

    fireEvent.click(screen.getAllByRole('button', { name: /Sources/ })[0]);
    fireEvent.click(screen.getByRole('switch', { name: 'Afficher BBC News' }));
    fireEvent.click(screen.getAllByRole('button', { name: /Flux/ })[0]);

    await screen.findByText('Le Parlement vote le budget');
    assert.strictEqual(screen.queryByText('Storm hits the coast'), null);
    assert.match(window.localStorage.getItem('newsscope_filters_v4') ?? '', /bbc/);
  });

  test('favori : ajouté depuis le flux, visible dans l’onglet Favoris', async () => {
    mockApi({ fetchedAt: new Date().toISOString(), items: ITEMS, sources: [] });
    render(<App />);
    await screen.findByText('Le Parlement vote le budget');

    fireEvent.click(screen.getAllByRole('button', { name: 'Ajouter aux favoris' })[0]);
    await waitFor(() => assert.ok(screen.getAllByRole('button', { name: 'Retirer des favoris' }).length >= 1));

    fireEvent.click(screen.getAllByRole('button', { name: /Favoris/ })[0]);
    await screen.findByRole('heading', { name: 'Favoris' });
    screen.getByText('Le Parlement vote le budget');
    assert.strictEqual(screen.queryByText('Storm hits the coast'), null);
  });

  test('erreur serveur : message clair et bouton Réessayer', async () => {
    mockApi({ items: [], sources: [] }, 502);
    render(<App />);
    await screen.findByRole('button', { name: 'Réessayer' });
    assert.ok(screen.getAllByText(/Aucune source n’a répondu/).length >= 1);
    screen.getByText(/Prochain essai automatique dans/);
  });

  test('service absent (page HTML en HTTP 200) : dit qu’attendre est inutile, et compte les essais', async () => {
    const fn = (async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })) as typeof fetch;
    window.fetch = fn;
    globalThis.fetch = fn;
    render(<App />);
    await screen.findByText(/Cela ne se réglera pas en attendant/);
    screen.getByText(/Essai sans succès à/);
    screen.getByText(/HTTP 200, text\/html/);
    assert.strictEqual(screen.queryByText(/Prochain essai automatique/), null);

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await screen.findByText(/2 essais sans succès depuis/);
  });

  test('panne passagère : le retour du réseau relance le chargement', async () => {
    mockApi({ items: [], sources: [] }, 502);
    render(<App />);
    await screen.findByText(/Prochain essai automatique dans/);
    mockApi({ fetchedAt: new Date().toISOString(), items: ITEMS, sources: [] });
    window.dispatchEvent(new window.Event('online'));
    await screen.findByText('Le Parlement vote le budget');
    assert.strictEqual(screen.queryByText(/Prochain essai automatique/), null);
  });

  test('Sources : ajout d’un flux RSS par son lien, articles affichés, puis retrait', async () => {
    const feedUrl = 'https://blog.example.org/rss';
    const fn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/news') return new Response(JSON.stringify({ fetchedAt: new Date().toISOString(), items: ITEMS, sources: [] }));
      assert.strictEqual(url, `/api/feed?url=${encodeURIComponent(feedUrl)}`);
      return new Response(
        JSON.stringify({
          fetchedAt: new Date().toISOString(),
          url: feedUrl,
          title: 'Le blog perso',
          site: 'blog.example.org',
          lang: 'fr',
          items: [{ ...ITEMS[0], id: 'tmp', url: 'https://blog.example.org/1', title: 'Billet du blog', publishedAt: new Date().toISOString() }],
        })
      );
    }) as typeof fetch;
    window.fetch = fn;
    globalThis.fetch = fn;

    render(<App />);
    await screen.findByText('Le Parlement vote le budget');
    fireEvent.click(screen.getAllByRole('button', { name: /Sources/ })[0]);
    fireEvent.change(screen.getByLabelText('Adresse du flux RSS'), { target: { value: 'blog.example.org/rss' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

    await screen.findByText(/« Le blog perso » ajouté/);
    assert.match(window.localStorage.getItem('newsscope_custom_feeds_v1') ?? '', /blog\.example\.org\/rss/);
    await waitFor(() => screen.getByText(/1 article\(s\)/));

    fireEvent.click(screen.getAllByRole('button', { name: /Flux/ })[0]);
    await screen.findByText('Billet du blog');

    fireEvent.click(screen.getAllByRole('button', { name: /Sources/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Le blog perso' }));
    assert.strictEqual(window.localStorage.getItem('newsscope_custom_feeds_v1'), '[]');
    fireEvent.click(screen.getAllByRole('button', { name: /Flux/ })[0]);
    await screen.findByText('Le Parlement vote le budget');
    assert.strictEqual(screen.queryByText('Billet du blog'), null);
  });
});
