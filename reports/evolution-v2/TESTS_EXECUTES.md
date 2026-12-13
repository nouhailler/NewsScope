# Compte-Rendu des Tests Exécutés — NewsScope Wire (V2)

**Date d'exécution :** 13 décembre 2026  
**Environnement :** Linux x64, Node.js v22, Vite v8.3.5, TypeScript 7.0.2, `tsx` 4.21.0, `jsdom` 31.3.0, `fake-indexeddb` 6.2.9

---

## 1. Vérification TypeScript (`npm run lint`)

- **Commande :** `npm run lint` (`tsc --noEmit`)
- **Résultat :** **SUCCÈS (code de sortie 0)** — 0 erreur sur l'ensemble du projet (`src/`, `server.ts`, `functions/api/gdelt.ts`, `shared/`, `tests/`).

---

## 2. Suite Automatisée Complète (`npm test`)

- **Commande :** `npm test` (`tsx --test tests/**/*.test.ts tests/**/*.test.tsx`)
- **Résultat :** **SUCCÈS — 63 / 63 tests passés sur 9 suites (0 échec, 0 ignoré)**

| Suite de tests | Périmètre | Résultat |
| :--- | :--- | :--- |
| `tests/dateUtils.test.ts` | Calcul de fraîcheur, drapeau démo, gestion dates absentes/invalides | **6 / 6 passés** |
| `tests/filters.test.ts` | Construction d'URL GDELT, agences, mots-clés, tri | **4 / 4 passés** |
| `tests/gdeltIntegration.test.ts` | Query builder avancé, retry 504, `Retry-After` 429, `AbortController`, Express HTTP réel (`server.ts`), Pages Function (`functions/api/gdelt.ts`) | **6 / 6 passés** |
| `tests/gdeltNormalizer.test.ts` | Extraction d'hôte, anti-spoofing, classement `other`, dates GDELT, SHA-256 FIPS 180-4 | **13 / 13 passés** |
| `tests/gdeltService.test.ts` | HTTP 200, 429, JSON invalide, liste vide, timeout, verrou anti-concurrence, fallback 404 | **7 / 7 passés** |
| `tests/indexedDB.integration.test.ts` | Migration v1→v2, isolation `demo_favorites`, rejet `isMock`, TTL 24h & LRU 250, archives, `presets`, purge | **9 / 9 passés** |
| `tests/modeSeparation.test.ts` | Isolation des modes `live` / `offline` / `demo` et vue détail | **7 / 7 passés** |
| `tests/storage.test.ts` | Assainissement URL, déduplication, taille UTF-8, favoris | **8 / 8 passés** |
| `tests/appIntegration.test.tsx` | Parcours React complets (`App`, `FiltresView`, `DetailView`, `JsonInspectorModal`) sur `jsdom` + `fake-indexeddb` | **3 / 3 passés** |

---

## 3. Build de Production (`npm run build`)

- **Commande :** `npm run build` (`vite build`)
- **Résultat :** **SUCCÈS (code de sortie 0, 560 ms)**
  - `dist/index.html` : `2.02 kB`
  - `dist/assets/index-Bv0AEACZ.css` : `47.34 kB`
  - `dist/assets/index-CvH3Fb7S.js` : `686.76 kB` (avertissement informatif Vite > 500 kB, aucune erreur bloquante)
  - Copie automatique de `public/_routes.json`, `public/sw.js` et `public/manifest.webmanifest` dans `dist/`.

---

## 4. Sonde Réseau Réelle GDELT (`node scripts/feasibility-check.mjs`)

- **Commande :** `node scripts/feasibility-check.mjs`
- **Horodatage :** `2026-12-13T20:42:44.611Z` (avec délai de 6 s entre requêtes)
- **Résultats mesurés et enregistrés dans `reports/feasibility-latest.json` :**
  - `afp.com` : `HTTP 429 Too Many Requests` (`rate_limited: true`)
  - `reuters.com` : `HTTP 429 Too Many Requests` (`rate_limited: true`)
  - `bloomberg.com` : `HTTP 429 Too Many Requests` (`rate_limited: true`)
  - Bilan : `0` succès, `3` rate-limits `429`, `0` exception réseau. L'IP mutualisée du conteneur est limitée par GDELT ; aucune réponse factice n'a été substituée.

---

## 5. Tests End-to-End Playwright (`tests/e2e/newsscope.spec.ts`)

- **Statut :** **Implémentés mais non exécutés dans cet environnement.**
- **Cause exacte :** Absence du binaire navigateur Chromium dans le conteneur isolé (`npx playwright install chromium` requis avant d'exécuter `npm run test:e2e`).

---

## 6. Audit de Sécurité Dépendances (`npm audit --omit=dev`)

- **Résultat :** `1` vulnérabilité transitive `high` signalée sur `ws@8.22.0` via `@google/genai@2.31.0` (dépendance issue du gabarit initial, non importée dans le code applicatif `src/` ni `server.ts`).
