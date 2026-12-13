# Rapport d'Évolution V2 — NewsScope Wire

**Date :** 13 décembre 2026  
**Référentiel initial :** Rapports d'audit `reports/audit/*` (`AUDIT_GLOBAL.md`, `MATRICE_FONCTIONNALITES.md`, `AUDIT_GDELT.md`, `AUDIT_CLOUDFLARE.md`, `AUDIT_DONNEES.md`, `TESTS_MANQUANTS.md`, `PLAN_ACTIONS.md`)  
**Version applicative :** `2.0.0`

---

## 1. Synthèse Exécutive

L'évolution V2 a transformé le prototype avancé audité le 13 décembre 2026 en une application cohérente, testée de bout en bout au niveau logique/DOM/IDB/proxy et architecturée pour **Cloudflare Pages + Pages Functions** comme pour **Node.js / Express**. Tous les comportements simulés identifiés lors de l'audit ont été soit implémentés réellement, soit remplacés par des états honnêtes (`null` / indisponible).

---

## 2. Changements Structurants Réalisés par Axe

### A. Déploiement Cloudflare Pages & Proxy `/api/gdelt` (Corrections B1, A2)
- **`shared/gdeltProxy.ts` :** Extraction d'une logique de validation et normalisation partagée entre Node/Express et Cloudflare Pages Functions (`buildValidatedGdeltTargetUrl`, `parseRetryAfterMs`, `PROXY_CORS_HEADERS`, validation de longueur `<= 1000` caractères et bornage `maxrecords` `1..100`).
- **`functions/api/gdelt.ts` :** Implémentation réelle de la Cloudflare Pages Function (`onRequestOptions` + `onRequestGet`) avec cache Edge `caches.default` (TTL 60 s), validation JSON avant mise en cache, timeout 9,5 s (`HTTP 504`), propagation de `429` + `Retry-After` et en-tête `X-Proxy-Engine: cloudflare-pages-function`.
- **`public/_routes.json` & `wrangler.toml` :** Routage explicite `/api/*` vers Pages Functions afin d'empêcher tout fallback HTML SPA sur l'API.
- **`server.ts` :** Alignement du timeout amont à 9,5 s (sous les 12 s du client), ajout d'une protection anti-rafale serveur (5 s), réponse `404` JSON sur toute route `/api/*` inconnue, et garde `isMainModule` pour permettre l'import sûr dans les suites de tests.

### B. Résilience Client GDELT & Suppression des Tempêtes Réseau (Correction B3)
- **`src/services/gdeltService.ts` :**
  - Ajout d'un garde contre les réponses obsolètes (`latestRequestSeq` + `AbortSignal`), d'un retry borné avec backoff + jitter sur `502`/`503`/`504`/timeout, du respect de l'en-tête `Retry-After` sur `429`, et de la détection de fallback HTML SPA (`text/html`) sur `/api/gdelt`.
  - Support complet dans `buildGdeltQueryUrl` des sujets thématiques (`TOPIC_QUERY_MAP`), langues (`FR` → `sourcelang:french`, `EN` → `sourcelang:english`), opérateurs booléens et plages UTC (`startdatetime` / `enddatetime` en mode `manual`).
- **`src/App.tsx` :** Suppression du double appel concurrent à la saisie dans `FiltresView` (`filters` retiré des dépendances du `useEffect` d'auto-fetch ; annulation via `activeRequestRef` `AbortController`), conservation des dépêches `live` déjà affichées lors d'une erreur `429` ou réseau ultérieure, et vidage propre sur réponse `200 OK` à 0 article.

### C. Séparation des Provenances & IndexedDB v2 (Corrections B2, A3, C3)
- **`src/utils/indexedDB.ts` :** Passage de la base `NewsScope_v1` en version `2` avec 5 object stores distincts : `dispatches` (cache temporaire TTL 24 h / borne LRU 250 entrées), `archives` (conservation pérenne), `favorites`, `demo_favorites` (strictement isolé) et `presets`. Migration non destructive v1 → v2 nettoyant les éventuelles dépêches `isMock` et favoris `doc_*` des stores réels. Rejet strict de tout article fictif dans les fonctions d'écriture réelles.
- **`src/utils/storage.ts` :** Séparation de `toggleRealFavorite` et `toggleDemoFavorite`, migration des favoris `localStorage` hérités, calcul réel de taille UTF-8 (`calculateStorageSize`) et `buildFavoritesExportPayload`.
- **`src/data/mockDispatches.ts` :** Balisage explicite `provenance: 'demo'`, `isMock: true`.

### D. Remplacement des Contrôles et Diagnostics Simulés (Corrections I1, I2, I3, I4, A4)
- **`FluxDirectView.tsx` :** Tri `recent`/`relevance` réel, filtre temporel réel `24h`/`7j`/`30j`, puces `other` et `aie`, suppression du repli erroné vers `'afp.com'`, libellé `'Jeu démo'` sur les mocks, bandeau d'erreur non destructif.
- **`FiltresView.tsx` :** Synchronisation `localFilters`, suppression de `"18.4k docs / 10min"` et `"38 dépêches estimées"`, comptage réel de compatibilité, aperçu réel `buildGdeltQueryUrl(localFilters, true)`, champs UTC `startDate`/`endDate`, sauvegarde/chargement/suppression réels de préréglages dans IndexedDB, réinitialisation cohérente à `batchLimit: 25`.
- **`DetailView.tsx` :** Suppression du faux état `isPurged` et du `setTimeout` de revalidation ; vrais boutons `"Archiver"` / `"Retirer du cache"`, vérification cryptographique réelle FIPS 180-4 SHA-256, lien sortant `cleanedUrl || canonicalUrl`.
- **`FavorisView.tsx` :** Onglets par provenance (`Favoris` / `Archives` / `Cache 24h`), puce `other`, copie presse-papier réelle sur `"Partager"`, nom de fichier cohérent, remplacement de `window.confirm` par une confirmation modale inline accessible, purge sélective `"Vider cache 24h"` vs `"Tout purger"`.
- **`JsonInspectorModal.tsx` :** Recherche initialisée à vide avec filtrage dynamique des feuilles et calcul de taille réel, `null` pour toute métrique non fournie par GDELT `artlist` (suppression de `-0.42`, `18.40`, `800`, `100`), recalcul SHA-256 en direct dans `Signatures`.
- **`NetworkDiagnosticDrawer.tsx` & `AProposView.tsx` :** Suppression complète de toutes les métriques, sondes et logs statiques ; affichage réel de `navigator.onLine`, Service Worker (`getRegistration()`), `getStorageDiagnostics()`, répartition réelle des agences chargées, sonde à la demande sur `/api/gdelt`, version `2.0.0` et licence `Apache-2.0`.

### E. Durcissement PWA & Couverture de Tests (Corrections A1, I5)
- **`public/sw.js` :** Passage à `newsscope-static-v2.0.0` (requêtes `/api/*` en network-only avec JSON `503` hors-ligne, fallback navigation `/index.html`, réponse `503` explicite pour assets non en cache).
- **Tests ajoutés :** `tests/indexedDB.integration.test.ts` (9 tests), `tests/gdeltIntegration.test.ts` (6 tests), `tests/appIntegration.test.tsx` (3 tests React + `jsdom` + `fake-indexeddb`), ainsi que `tests/e2e/newsscope.spec.ts` (Playwright).
