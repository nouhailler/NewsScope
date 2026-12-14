import './setupDom';
import React from 'react';
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import App from '../src/App';
import { resetRateLimitCooldownForTests } from '../src/services/gdeltService';
import { resetDbPromiseForTests } from '../src/utils/indexedDB';
import { DetailView } from '../src/components/DetailView';
import { JsonInspectorModal } from '../src/components/JsonInspectorModal';
import { Dispatch } from '../src/types';

async function resetAppEnvironment(): Promise<void> {
  cleanup();
  window.localStorage.clear();
  resetRateLimitCooldownForTests();
  resetDbPromiseForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('NewsScope_v1');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe('NewsScope Full UI + IndexedDB + GDELT Integration Tests', () => {
  const originalFetch = window.fetch;

  beforeEach(async () => {
    await resetAppEnvironment();
  });

  afterEach(() => {
    cleanup();
    window.fetch = originalFetch;
    globalThis.fetch = originalFetch;
  });

  test('Live mode renders GDELT articles, preserves them on 429 error, and keeps Demo & Offline strictly isolated', async () => {
    let fetchCalls = 0;
    const mockArticles = [
      {
        url: 'https://www.reuters.com/markets/ecb-policy-2026?utm_source=test',
        title: 'BCE : Décision monétaire confirmée à Francfort',
        seendate: '20261213103000',
        domain: 'reuters.com',
        language: 'French',
        sourcecountry: 'France',
      },
      {
        url: 'https://syndication-tierce.example/news/reuters-quote',
        title: 'Reprise tierce à exclure par défaut',
        seendate: '20261213093000',
        domain: 'syndication-tierce.example',
        language: 'French',
        sourcecountry: 'France',
      },
    ];

    const stubFetch = async () => {
      fetchCalls++;
      if (fetchCalls === 1) {
        return new Response(JSON.stringify({ articles: mockArticles }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Proxy-Engine': 'test' },
        });
      }
      return new Response('Rate limited', {
        status: 429,
        headers: { 'Retry-After': '8' },
      });
    };

    window.fetch = stubFetch as typeof fetch;
    globalThis.fetch = stubFetch as typeof fetch;

    // Le filtre strict n'est plus actif par défaut (V3) : on l'active explicitement pour ce scénario
    window.localStorage.setItem(
      'newsscope_last_filters_v3',
      JSON.stringify({ sourceScope: 'agencies', excludeThirdParty: true })
    );

    render(<App />);

    // 1. Live article from reuters.com appears; third-party article is excluded by excludeThirdParty=true
    await waitFor(() => {
      assert.ok(screen.getByText('BCE : Décision monétaire confirmée à Francfort'));
    });
    assert.strictEqual(screen.queryByText('Reprise tierce à exclure par défaut'), null);
    // No mock article must appear in Live mode
    assert.strictEqual(
      screen.queryByText(/Christine Lagarde confirme l'accélération des baisses/),
      null
    );

    // 2. Pin the live article to real favorites
    const favButton = screen.getByRole('button', { name: /Ajouter aux favoris/i });
    fireEvent.click(favButton);

    // 3. Switch to Demo mode & pin a demo dispatch
    const demoToggle = screen.getByRole('button', { name: /Passer en Mode Démo/i });
    fireEvent.click(demoToggle);

    await waitFor(() => {
      assert.ok(screen.getByText(/Christine Lagarde confirme l'accélération des baisses/));
    });

    const demoFavButtons = screen.getAllByRole('button', { name: /Ajouter aux favoris/i });
    fireEvent.click(demoFavButtons[0]);

    // 4. Switch to Offline mode -> ONLY real cached/archived article appears, NEVER demo article
    const offlineToggle = screen.getByRole('button', { name: /Basculer le mode hors-ligne/i });
    fireEvent.click(offlineToggle);

    await waitFor(() => {
      assert.ok(screen.getByText('BCE : Décision monétaire confirmée à Francfort'));
    });
    assert.strictEqual(
      screen.queryByText(/Christine Lagarde confirme l'accélération des baisses/),
      null
    );

    // 5. Return online in Live mode -> trigger refresh -> 429 error preserves previously loaded live article
    resetRateLimitCooldownForTests();
    fireEvent.click(offlineToggle); // back online
    const liveSwitch = screen.getByRole('button', { name: /Passer en GDELT Direct/i });
    fireEvent.click(liveSwitch);

    await waitFor(() => {
      assert.ok(fetchCalls >= 2);
      assert.ok(screen.getByText('BCE : Décision monétaire confirmée à Francfort'));
    });
  });

  test('Editing filters in FiltresView does NOT trigger network storms until user clicks Apply, and saves real presets', async () => {
    let fetchCount = 0;
    const stubFetch = async (url: RequestInfo | URL) => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          articles: [
            {
              url: `https://www.bloomberg.com/news/item-${fetchCount}`,
              title: `Article Bloomberg #${fetchCount} (${String(url).includes('ASML') ? 'ASML' : 'Init'})`,
              seendate: '20261213110000',
              domain: 'bloomberg.com',
              language: 'French',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    window.fetch = stubFetch as typeof fetch;
    globalThis.fetch = stubFetch as typeof fetch;

    render(<App />);

    await waitFor(() => {
      assert.strictEqual(fetchCount, 1);
    });

    // Navigate to Filtres tab via BottomNav
    const filtresTabBtn = screen.getByRole('button', { name: /Filtres/i });
    fireEvent.click(filtresTabBtn);

    // Reset cooldown for test so explicit Apply is allowed immediately
    resetRateLimitCooldownForTests();

    // Type keyword & toggle language -> MUST NOT call fetch on each keystroke!
    const keywordInput = screen.getByPlaceholderText(/ex: inflation, semi-conducteurs/i);
    fireEvent.change(keywordInput, { target: { value: 'ASML' } });
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));

    assert.strictEqual(fetchCount, 1);

    // Save preset into IndexedDB
    const presetInput = screen.getByPlaceholderText(/Nom du préréglage/i);
    fireEvent.change(presetInput, { target: { value: 'Veille ASML' } });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/i }));

    await waitFor(() => {
      assert.ok(screen.getByText(/Préréglage « Veille ASML » enregistré/i));
      assert.ok(screen.getByText('Veille ASML'));
    });

    // Explicitly click Apply -> triggers single fetch with updated filters
    fireEvent.click(screen.getByRole('button', { name: /Appliquer les filtres et actualiser le flux/i }));

    await waitFor(() => {
      assert.strictEqual(fetchCount, 2);
      assert.ok(screen.getByText(/Article Bloomberg #2 \(ASML\)/));
    });
  });

  test('DetailView verifies real SHA-256 and triggers real cache removal; JsonInspectorModal filters dynamically without fake numbers', async () => {
    const { calculateSha256 } = await import('../src/services/gdeltNormalizer');
    const url = 'https://www.reuters.com/markets/real-check';
    const title = 'Titre authentique Reuters';
    const validSha = calculateSha256(`${url}::${title}`);

    const realDispatch: Dispatch = {
      id: 'gdelt_20261213100000_test_0',
      isMock: false,
      provenance: 'cache',
      agency: 'reuters',
      agencyLabel: 'REUTERS',
      agencyClass: '',
      isCanonical: true,
      isVerified: true,
      timestamp: '2026-12-13T10:00:00Z',
      timeAgo: 'À l’instant',
      utcTime: '10:00:00 UTC',
      title,
      excerpt: 'Extrait officiel',
      category: 'FINANCE',
      thematicTags: ['#GDELT_DOC2'],
      sha256: validSha,
      canonicalUrl: url,
      cleanedUrl: url,
      removedTrackersCount: 0,
      gkgId: 'GDELT-20261213100000',
      sourceDomain: 'reuters.com',
      offlineAvailable: true,
      language: 'fra',
    };

    let cacheRemovedId: string | null = null;
    render(
      <DetailView
        dispatch={realDispatch}
        isFavorite={false}
        isArchived={false}
        onToggleFavorite={() => {}}
        onRemoveFromCache={async (id) => {
          cacheRemovedId = id;
          return true;
        }}
        onBack={() => {}}
        onOpenJsonInspector={() => {}}
        onGoToFavorites={() => {}}
      />
    );

    // Real SHA-256 verification button
    fireEvent.click(screen.getByRole('button', { name: /Vérifier SHA-256/i }));
    assert.ok(screen.getByText(/Empreinte SHA-256 vérifiée \(FIPS 180-4 exact/i));

    // Real cache removal button
    fireEvent.click(screen.getByRole('button', { name: /Retirer du cache/i }));
    await waitFor(() => {
      assert.strictEqual(cacheRemovedId, realDispatch.id);
      assert.ok(screen.getByText(/Entrée supprimée du cache temporaire/i));
    });

    cleanup();

    // JsonInspectorModal: starts with empty filter, shows null for unavailable artlist metrics, filters dynamically
    render(<JsonInspectorModal dispatch={realDispatch} onClose={() => {}} />);

    // Confirm zero fabricated "-0.42" or "18.40" or "800"
    assert.strictEqual(screen.queryByText(/-0\.42/), null);
    assert.strictEqual(screen.queryByText(/18\.40/), null);

    const searchInput = screen.getByPlaceholderText(/Filtrer clés ou valeurs/i);
    fireEvent.change(searchInput, { target: { value: 'source_domain' } });
    assert.ok(screen.getByText(/1 correspondance/i));
    assert.ok(screen.getByText('"reuters.com"'));
  });
});
