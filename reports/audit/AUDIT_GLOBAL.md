# Audit Technique et Fonctionnel Global — NewsScope Wire

**Dépôt audité :** `nouhailler/NewsScope` (espace local `/app/applet`)  
**Date de l'audit :** 13 décembre 2026 (19:58 – 20:03 UTC)  
**Nature de la mission :** Audit technique et fonctionnel strict sans modification du code source existant.

---

## 1. Résumé Exécutif

NewsScope Wire présente une interface soignée et plusieurs briques TypeScript pures bien structurées depuis les correctifs précédents (normalisation GDELT DOC 2.0, validation anti-spoofing de domaine, hachage SHA-256 FIPS 180-4, assainisseur d'URL, utilitaire de fraîcheur UTC et serveur proxy Node.js/Express `server.ts`). En outre, la validation statique (`npm run lint`), les tests unitaires existants (`npm test` : 45/45 sur 6 suites) et le build client (`npm run build` : 497 ms) s'exécutent avec succès.

Toutefois, l'audit approfondi démontre un écart important entre la promesse affichée (terminal temps réel GDELT prêt pour Cloudflare Pages, diagnostics réseau, filtrage avancé, stockage souverain unifié) et la réalité exécutable :
1. **La connexion live GDELT n'est pas validée en exécution réelle :** les 4 sondes directes et le test via `server.ts` `/api/gdelt` exécutés le 13 décembre 2026 ont tous échoué (`429 Too Many Requests`, timeouts `8.5s`/`10s`/`12s`, `504 Gateway Timeout`, `fetch failed`), rejoignant l'échec `3/3` déjà consigné dans `reports/feasibility-latest.json` (28 octobre 2026). De plus, une réponse `429` de GDELT n'inclut **pas** d'en-tête `Access-Control-Allow-Origin`.
2. **Le déploiement Cloudflare Pages en production est inopérant pour le flux direct :** aucun dossier `functions/`, aucun fichier `functions/api/gdelt.ts` (ni `functions/api/news.ts` cité dans l'UI), et aucun `wrangler.toml` n'existent dans le dépôt. Cloudflare Pages n'exécute pas `server.ts`.
3. **Plusieurs écrans et contrôles clés restent simulés ou décoratifs :** `NetworkDiagnosticDrawer.tsx` (100 % codé en dur), le diagnostic système d'`AProposView.tsx`, la recherche et les valeurs de repli de `JsonInspectorModal.tsx`, plusieurs filtres et indicateurs de `FiltresView.tsx` (topics, langue, `excludeThirdParty`, dates `Manuel`, estimation `"38 dépêches"`, préréglage IndexedDB factice), le tri/fenêtre rapide de `FluxDirectView.tsx`, et les boutons purge/revalidation de `DetailView.tsx`.
4. **Des défauts de cohérence persistent dans la gestion des données et des requêtes :** fuite inter-modes si une dépêche de démonstration est épinglée en favori puis qu'on passe en mode direct ou hors-ligne, split-brain `localStorage`/`IndexedDB`, et double appel GDELT déclenchant le verrou de concurrence à chaque frappe dans `FiltresView`.

---

## 2. Architecture Réellement Observée

- **Frontend SPA :** React `19.0.1`, TypeScript (`^7.0.2`), Tailwind CSS v4 (`@tailwindcss/vite`), Vite `8.3.5` (`dist/` généré : `index.html` + `assets/index-*.js` de `699.11 kB` + `assets/index-*.css` de `47.60 kB`).
- **Composants & Vues :** `App.tsx`, `Header.tsx`, `BottomNav.tsx`, `FluxDirectView.tsx`, `DetailView.tsx`, `FavorisView.tsx`, `FiltresView.tsx`, `AProposView.tsx`, `FreshnessBanner.tsx`, `PWAInstallButton.tsx`, `JsonInspectorModal.tsx`, `NetworkDiagnosticDrawer.tsx`, `AuditModal.tsx`.
- **Couche réseau & normalisation :** `src/services/gdeltService.ts` + `src/services/gdeltNormalizer.ts` + `vite.config.ts` (proxy dev `/api/gdelt`) + `server.ts` (serveur Express Node.js avec `/api/gdelt` et cache mémoire 60 s).
- **Stockage & PWA :** `src/utils/indexedDB.ts` (`NewsScope_v1`, stores `dispatches` et `favorites`), `src/utils/storage.ts` (`localStorage` + export JSON/MD + assainissement URL), `public/sw.js`, `public/manifest.webmanifest`, `src/main.tsx`, `src/hooks/usePWAInstall.ts`.
- **Tests & CI :** `.github/workflows/ci.yml` exécutant `npm ci`, `npm run lint`, `npm test` (6 suites `node:test` via `tsx`) et `npm run build`.

---

## 3. Synthèse des Fonctionnalités Auditées & Problèmes Détectés

Voir le détail ligne par ligne dans `MATRICE_FONCTIONNALITES.md` et les rapports thématiques (`AUDIT_GDELT.md`, `AUDIT_CLOUDFLARE.md`, `AUDIT_DONNEES.md`, `TESTS_MANQUANTS.md`).

### Résumé par niveau de maturité constaté
- **Vérifiés techniquement (briques pures & serveur Node local) :**
  - `gdeltNormalizer.ts` (anti-spoofing, classement `other`, SHA-256 FIPS 180-4 UTF-8, `parseGdeltDate`).
  - `dateUtils.ts` (`getFreshnessInfo`), `storage.ts` (`sanitizeUrl`), `buildGdeltQueryUrl`.
  - `server.ts` vérifié sur `127.0.0.1:3999` pour la distribution `dist/`, fallback SPA, `manifest.webmanifest`, `sw.js`, `OPTIONS /api/gdelt` CORS et gestion `504 Gateway Timeout` JSON.
- **Implémentés mais non vérifiés bout en bout :**
  - Ingestion live GDELT `200 OK` (bloquée par `429` et timeouts lors de tous les essais).
  - Persistance IndexedDB réelle, enregistrement Service Worker, installation PWA et mode hors-ligne complet en navigateur réel (`sw.js` ne précache pas `dist/assets/index-*.js|.css`).
  - Interactions UI React (`DetailView`, `FavorisView`, `FluxDirectView`, `FiltresView` agences/mots-clés).
- **Simulés / Décoratifs :**
  - `NetworkDiagnosticDrawer.tsx` dans son intégralité (`18 ms`, `42/100 000`, `functions/api/news.ts`, `handleRetryDirect` par `setTimeout`).
  - `AProposView.tsx` bloc Diagnostic Système (`handleRunDiagnostic` par `setTimeout`, statuts verts codés en dur, `TS 5.4`, `functions/api/news.ts`, `Licence MIT`).
  - `JsonInspectorModal.tsx` (barre de recherche `'sentiment'` inerte, arbre `gkg_telemetry` hardcodé, valeurs fallback fictives `100` / `-0.42` / `800` / `142` / `bloomberg.com` par défaut, hash tronqué 49 car.).
  - `FluxDirectView.tsx` boutons de tri `Plus récentes` / `Pertinence` et fenêtre `24h` / `7j` / `30j`.
  - `FiltresView.tsx` : compteur `"18.4k docs / 10min"`, estimation `"38 dépêches estimées"`, bouton `"Enregistrer comme préréglage d'alerte"` (`"Préréglage mémorisé dans IndexedDB ✓"` sans persistance), champs `startDate`/`endDate` statiques, aperçu payload injectant `"taux BCE" OR "semi-conducteurs"`, et filtres déconnectés (`activeTopics`, `language`, `excludeThirdParty`, `manual`).
  - `DetailView.tsx` boutons `"Retirer du cache"` (`isPurged` visuel uniquement) et `"Re-valider la signature"` (`setTimeout`).
  - `FavorisView.tsx` bouton `"Partager"` dans la bannière d'export (toast sans écriture presse-papier).
- **Non implémentés :**
  - Cloudflare Pages Functions (`functions/api/gdelt.ts`, `wrangler.toml`, routage `/api/*`).
  - Séparation dédiée `Archives` vs `Cache` et mécanisme LRU 7 jours / plafond 250 dépêches.
  - Tests React/DOM, tests IndexedDB réels et tests E2E Playwright.

---

## 4. Limites de l'Audit

1. **Absence d'exécution navigateur headless (Playwright / Chromium) :** l'exécution réelle du Service Worker, d'IndexedDB dans un moteur DOM, des modales React et du comportement CSS/responsive n'a pas été exécutée visuellement dans un navigateur ; l'analyse UI et d'état repose sur l'inspection intégrale du code source TypeScript/JSX combinée à l'exécution Node/Express.
2. **Conditions réseau GDELT dans l'environnement d'audit :** les sondes réseau vers `https://api.gdeltproject.org/api/v2/doc/doc` ont rencontré HTTP `429` (sans en-tête CORS) et des dépassements de délai (`>8.5s` à `>12s`), ne permettant pas d'observer un payload `200 OK` live durant la fenêtre d'audit.
3. **Absence de compte/CLI Cloudflare Pages connecté :** le comportement Cloudflare Pages a été audité à partir du contenu réel du dépôt et du build `dist/`, sans déploiement effectif sur un projet Cloudflare distant.

---

## 5. Réponses Explicites aux 10 Questions Finales

1. **Quelles fonctionnalités fonctionnent réellement de bout en bout ?**  
   La compilation TypeScript/Vite (`npm run lint`, `npm run build`), les 45 tests unitaires sur fonctions pures/mockées (`npm test`), le serveur Express local (`server.ts`) pour servir `dist/`, le SPA fallback, `/manifest.webmanifest`, `/sw.js`, `OPTIONS /api/gdelt` et la remontée JSON d'erreur `504`, ainsi que les fonctions pures de normalisation (`gdeltNormalizer.ts`), de calcul SHA-256 FIPS 180-4, d'assainissement d'URL (`sanitizeUrl`) et de calcul de fraîcheur (`dateUtils.ts`).
2. **Quelles fonctionnalités sont partiellement implémentées ou non vérifiées ?**  
   La récupération live GDELT DOC 2.0 (`gdeltService.ts`, non validée en `200 OK` réel suite aux `429`/timeouts et affectée par un double appel à la saisie dans `FiltresView`), la persistance IndexedDB + synchronisation `localStorage` (code présent mais non testé en navigateur réel et affecté par un split-brain), la séparation des modes dans `App.tsx` (fuite via `cachedDispatches` si favori posé en Démo), la PWA/Service Worker (`sw.js` ne précache pas `dist/assets/index-*.js|.css` et n'est pas testée en navigateur), et les écrans `FluxDirectView`, `DetailView`, `FavorisView`.
3. **Quelles fonctionnalités sont simulées ou décoratives ?**  
   `NetworkDiagnosticDrawer.tsx` (toutes les sondes, latences, matrice agences, logs console, bouton `Re-tester`), le diagnostic système dans `AProposView.tsx` (`TEST EN DIRECT` et statuts verts), la recherche `'sentiment'` + l'arbre + les valeurs fallback de `JsonInspectorModal.tsx`, le tri et la fenêtre temporelle rapides dans `FluxDirectView.tsx`, l'estimation `"38 dépêches"`, `"18.4k docs"`, le préréglage IndexedDB, les dates ISO statiques, les topics/langue/`excludeThirdParty` dans `FiltresView.tsx`, les boutons purge cache/revalidation signature dans `DetailView.tsx`, et le bouton `Partager` export JSON dans `FavorisView.tsx`.
4. **Les données affichées par défaut sont-elles réelles ou synthétiques ?**  
   Par défaut au premier lancement, `getDataMode()` retourne `'live'` (`storage.ts:223`), donc le flux principal tente d'interroger GDELT (et affiche soit les articles reçus, soit l'état vide/erreur HTTP si GDELT échoue, sans repli sur `mockDispatches.ts`). En revanche, les données synthétiques (`mockDispatches.ts`) sont chargées dès le passage en Mode Démo, **et** plusieurs vues secondaires (`NetworkDiagnosticDrawer`, `AProposView`, `JsonInspectorModal`, métriques de `FiltresView`) affichent par défaut des valeurs statiques/synthétiques codées en dur.
5. **Le filtrage et la recherche agissent-ils sur de vraies requêtes GDELT ou seulement en local ?**  
   Uniquement de manière partielle : dans `FiltresView.tsx`, les cases agences, le champ `keyword`, `timeWindow` (hors `manual`), `sortMode` et `batchLimit` modifient l'URL envoyée à GDELT (avec bug de double appel sur frappe), tandis que `activeTopics`, `language`, `excludeThirdParty`, `startDate` et `endDate` n'agissent **ni** sur GDELT **ni** en local. Dans `FluxDirectView.tsx`, la barre de recherche et les puces Reuters/Bloomberg/AFP filtrent uniquement en mémoire locale, et les boutons `Plus récentes` / `Pertinence` / `24h` / `7j` / `30j` n'agissent nulle part.
6. **La séparation entre données en direct, données en cache, archives et mode démo est-elle totalement fiable ?**  
   **Non.** `activeDispatches` sépare bien `live`, `demo` et `offline` tant qu'aucun favori n'a été créé en mode Démo. Mais si l'utilisateur épingle une dépêche en Mode Démo, `handleToggleFavorite` l'enregistre dans IndexedDB `dispatches` et `cachedDispatches` (`App.tsx:148-153`), ce qui la fait ensuite apparaître en Mode Hors-Ligne et dans `FavorisView` en Mode Direct. De plus, la notion d'« Archives » distincte du cache n'est pas implémentée.
7. **Le proxy serveur ou Cloudflare Pages Functions fonctionne-t-il réellement en production ?**  
   Le proxy Node.js/Express (`server.ts`) fonctionne localement (testé sur port `3999` : `OPTIONS` 200 avec CORS, `GET /api/gdelt` retournant `504` JSON propre après timeout GDELT de 10 s), mais son cache `HIT` n'a pas pu être vérifié faute de réponse `200 OK` de GDELT. En revanche, **Cloudflare Pages Functions n'existe pas dans le dépôt** (`functions/` absent) et ne peut donc pas fonctionner sur Cloudflare Pages.
8. **La persistance locale fonctionne-t-elle sans perte de données ?**  
   Elle n'est **pas fiable et non vérifiée en navigateur** : `App.tsx` lit initialement `localStorage` et utilise `getStoredFavorites()` lors des toggles (split-brain avec IndexedDB), ne réconcilie pas la suppression complète d'IndexedDB, ne retire pas les articles de `STORE_DISPATCHES` lors de la suppression d'un favori, et ne dispose d'aucun test automatisé sous moteur IndexedDB réel.
9. **La suite de tests actuelle prouve-t-elle le fonctionnement réel de l'application ?**  
   **Non.** Les 45 tests passants portent sur des fonctions pures, des `mockFetch` (`gdeltService.test.ts`), des fonctions réécrites localement dans le test (`modeSeparation.test.ts` n'importe pas `App.tsx`) et un environnement Node sans DOM ni IndexedDB (`storage.test.ts`). Aucun test UI React ni E2E n'existe.
10. **L'application peut-elle être déployée en l'état sur Cloudflare Pages ?**  
    **Non** pour une utilisation en production du flux en direct (seul le rendu statique et le Mode Démo fonctionneraient, `/api/gdelt` étant absent sur Cloudflare Pages et les appels directs navigateur vers GDELT étant bloqués par CORS sur HTTP 429).

---

## 6. Verdict Final

### **Prototype avancé / Démo partiellement connectée**

**Justification factuelle :**  
Le projet dépasse la simple maquette statique grâce à un socle TypeScript réel et testé unitairement (normalizer GDELT, anti-spoofing, SHA-256 FIPS 180-4, assainisseur d'URL, séparation de base des modes et serveur Express `server.ts`). Néanmoins, le niveau **Prototype avancé / Démo partiellement connectée** s'impose parce que :
1. Aucune récupération réelle `200 OK` depuis GDELT DOC 2.0 n'a pu être démontrée en exécution réelle (ni le 28/10/2026 ni le 13/12/2026).
2. La cible de déploiement Cloudflare Pages annoncée est dépourvue de sa fonction Edge `/api/gdelt`.
3. Plusieurs composants centraux d'inspection, de filtrage et de diagnostic (`NetworkDiagnosticDrawer`, `AProposView`, `JsonInspectorModal`, une grande part de `FiltresView`, le tri/fenêtre de `FluxDirectView`, purge/revalidation de `DetailView`) reposent encore sur des comportements simulés ou déconnectés.
