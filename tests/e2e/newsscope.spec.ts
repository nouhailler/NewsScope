import { test, expect } from '@playwright/test';

const SAMPLE_GDELT_RESPONSE = {
  articles: [
    {
      url: 'https://www.reuters.com/markets/europe/ecb-decision-2026?utm_source=newsletter',
      title: 'BCE : Maintien du cap sur la stabilité des prix en zone euro',
      seendate: '20261213101500',
      domain: 'reuters.com',
      language: 'French',
      sourcecountry: 'France',
    },
    {
      url: 'https://www.bloomberg.com/news/articles/2026-12-13/semiconductor-supply',
      title: 'Semi-conducteurs : Hausse des capacités de production en Europe',
      seendate: '20261213094500',
      domain: 'bloomberg.com',
      language: 'French',
      sourcecountry: 'United States',
    },
  ],
};

test.describe('NewsScope Wire V2 — Parcours E2E Utilisateur', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('/api/gdelt**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'X-Proxy-Engine': 'playwright-mock-proxy',
          'X-Cache-Status': 'MISS',
        },
        body: JSON.stringify(SAMPLE_GDELT_RESPONSE),
      });
    });
  });

  test('parcours complet Live -> Détail -> Favoris/Archives -> Démo isolée -> Offline', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Flux Live chargé via /api/gdelt
    await expect(
      page.getByText('BCE : Maintien du cap sur la stabilité des prix en zone euro')
    ).toBeVisible();

    // 2. Ajout aux favoris et consultation du détail
    await page
      .getByRole('button', { name: 'Ajouter aux favoris' })
      .first()
      .click();
    await page
      .getByText('BCE : Maintien du cap sur la stabilité des prix en zone euro')
      .click();

    await expect(page.getByRole('button', { name: /Vérifier SHA-256/i })).toBeVisible();
    await page.getByRole('button', { name: /Vérifier SHA-256/i }).click();
    await expect(page.getByText(/Empreinte SHA-256 vérifiée/i)).toBeVisible();

    // 3. Inspection JSON dynamique
    await page.getByRole('button', { name: /Ouvrir l'inspecteur JSON/i }).click();
    await expect(page.getByText('Inspecteur Payload JSON Réel')).toBeVisible();
    await page.getByPlaceholder(/Filtrer clés ou valeurs/i).fill('provenance');
    await expect(page.getByText('"live"', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Fermer l'inspecteur/i }).first().click();

    // 4. Mode Démo isolé puis Offline (vérifier l'absence de fuite démo)
    await page.getByRole('button', { name: 'Flux', exact: true }).click();
    await page.getByRole('button', { name: /Passer en Mode Démo/i }).click();
    await expect(page.getByText(/Mode Démonstration Actif/i)).toBeVisible();

    await page.getByRole('button', { name: /Basculer le mode hors-ligne/i }).click();
    await expect(
      page.getByText('BCE : Maintien du cap sur la stabilité des prix en zone euro')
    ).toBeVisible();
    await expect(
      page.getByText(/Christine Lagarde confirme l'accélération des baisses/)
    ).toHaveCount(0);
  });

  test('filtres et enregistrement de préréglage dans IndexedDB sans rafale réseau', async ({
    page,
  }) => {
    let proxyCalls = 0;
    await page.route('/api/gdelt**', async (route) => {
      proxyCalls++;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SAMPLE_GDELT_RESPONSE),
      });
    });

    await page.goto('/');
    await expect(
      page.getByText('BCE : Maintien du cap sur la stabilité des prix en zone euro')
    ).toBeVisible();
    const initialCalls = proxyCalls;

    await page.getByRole('button', { name: 'Filtres', exact: true }).click();
    await page.getByPlaceholder(/ex: inflation, semi-conducteurs/i).fill('inflation');
    expect(proxyCalls).toBe(initialCalls);

    await page.getByPlaceholder(/Nom du préréglage/i).fill('Alerte Inflation');
    await page.getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText('Alerte Inflation', { exact: true })).toBeVisible();
  });
});
