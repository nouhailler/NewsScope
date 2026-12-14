# Guide de Validation & Tests Automatisés — NewsScope Wire (V3)

## 1. Stratégie de Test Multi-Niveaux

La suite de tests automatisés de NewsScope Wire V2 couvre les utilitaires métier, la sécurité de provenance, la résilience proxy/client, la persistance IndexedDB v2 et les parcours React complets sous DOM simulé (`jsdom` + `fake-indexeddb`).

### A. Suite automatisée Node.js (`npm test` — 84 tests)

1. **`tests/dateUtils.test.ts` (6 tests) :**
   - Tranches de fraîcheur (`< 1h`, `< 6h`, `Hier`), drapeau `isMock`, dates vides ou invalides sans repli vers `Date.now()`.
2. **`tests/filters.test.ts` (19 tests) :**
   - Construction de requêtes GDELT par périmètre (agences / presse / toutes), vérification systématique de la syntaxe (pas de `AND`/`NOT`, pas de parenthèses imbriquées ou sans `OR`), thèmes fusionnés, tri `HybridRel`, assainissement des mots-clés saisis.
   - **`tests/gdeltV3.test.ts` (6 tests) :** réparation JSON, `{}` vide, presse reconnue et langue `French`, filtres par défaut, `QUERY_REJECTED` (proxy et direct), attente du cooldown.
3. **`tests/gdeltIntegration.test.ts` (6 tests) :**
   - `buildGdeltQueryUrl` complet (langue, `activeTopics`, syntaxe booléenne, dates UTC `manual` vers `startdatetime`/`enddatetime`).
   - Retry borné sur `504`, respect de `Retry-After` sur `429`, annulation externe `AbortController`.
   - Tests HTTP réels du serveur Express (`server.ts`) : validation `400`, cache `MISS`/`HIT`, forwarding `429`, réponse `404` JSON sur route `/api/*` inconnue.
   - Tests unitaires directs de la Cloudflare Pages Function (`functions/api/gdelt.ts`) : `OPTIONS`, validation, cache `caches.default`, `429` et `502` sur réponse non-JSON.
4. **`tests/gdeltNormalizer.test.ts` (13 tests) :**
   - Extraction d'hôte, détection anti-spoofing (`reuters.com.example.org`, `fake-bloomberg.com`), classement `other`, rejet des URL non-HTTP, dates GDELT et vecteurs FIPS 180-4 SHA-256.
5. **`tests/gdeltService.test.ts` (7 tests) :**
   - Ingestion `200 OK`, gestion `429`, JSON invalide, tableau vide, timeout `AbortError`, verrou anti-concurrence et repli direct sur `404` proxy.
6. **`tests/indexedDB.integration.test.ts` (9 tests — `fake-indexeddb`) :**
   - Migration v1 → v2 nettoyant les entrées `isMock` des stores réels et isolant les favoris `doc_*`.
   - Rejet strict des articles fictifs dans `dispatches`, `archives` et `favorites`.
   - Isolation stricte de `demo_favorites`.
   - Expiration TTL 24 h et borne LRU 250 entrées sur le cache tout en préservant les `archives`.
   - `purgeCacheOnly`, suppression unitaire cache/archive, CRUD complet des `presets`, diagnostics réels et export JSON.
7. **`tests/modeSeparation.test.ts` (7 tests) :**
   - Isolation des flux `live`, `offline` et `demo` sans fuite vers la liste ou la vue détail.
8. **`tests/storage.test.ts` (8 tests) :**
   - Assainissement `sanitizeUrl`, déduplication canonique, calcul réel `calculateStorageSize` en octets UTF-8 et intégrité des favoris.
9. **`tests/appIntegration.test.tsx` (3 tests — `@testing-library/react` + `jsdom` + `fake-indexeddb`) :**
   - Parcours complet `App` : rendu GDELT en direct, filtrage `excludeThirdParty`, épinglage favori réel, isolation favori Démo, vérification mode `offline` sans fuite Démo, conservation des dépêches lors d'un `429` ultérieur.
   - Édition de filtres dans `FiltresView` sans tempête de requêtes avant clic `Appliquer`, et sauvegarde réelle de préréglage IndexedDB.
   - Vérification SHA-256 FIPS 180-4 en direct dans `DetailView`, suppression réelle du cache et filtrage dynamique sans valeurs fabriquées dans `JsonInspectorModal`.

---

## 2. Exécution des Tests

```bash
# 1. Suite automatisée complète (unitaires, IDB, proxy & React UI)
npm test

# 2. Vérification stricte TypeScript
npm run lint

# 3. Compilation de production
npm run build
```

Résultat vérifié le 13 décembre 2026 : `63/63` tests passés sur `9` suites (`0` échec), `tsc --noEmit` code `0`, `vite build` code `0`.

---

## 3. Suite End-to-End Playwright (`tests/e2e/newsscope.spec.ts`)

Une suite E2E Playwright est configurée (`playwright.config.ts`, script `npm run test:e2e`) pour tester dans un navigateur Chromium réel contre le build `dist/` servi par Express :
- Flux live avec interception `/api/gdelt`, filtrage, favoris et séparation stricte Démo / Hors-Ligne.
- Enregistrement et réponse offline du Service Worker (`public/sw.js`).
- Préservation des articles et affichage d'erreur en cas de `429` réseau.

**Note d'environnement :** L'exécution de Playwright requiert le téléchargement préalable du binaire Chromium (`npx playwright install chromium`), non disponible dans ce conteneur isolé.

---

## 4. Test de Connectivité Réelle GDELT

```bash
node scripts/feasibility-check.mjs
```

Écrit les résultats mesurés sans modification dans `reports/feasibility-latest.json`. Lors de l'exécution du 13/12/2026 à 20:42 UTC depuis l'IP du conteneur, les 3 domaines (`afp.com`, `reuters.com`, `bloomberg.com`) ont reçu `HTTP 429 Too Many Requests` de GDELT.
