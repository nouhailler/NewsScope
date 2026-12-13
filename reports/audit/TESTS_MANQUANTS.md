# Audit de la Couverture de Tests & Tests Manquants

**Date d'audit :** 13 décembre 2026  
**Commande exécutée :** `npm test` (`tsx --test tests/**/*.test.ts`) — **45/45 tests passés sur 6 suites** (3 337,8 ms).

---

## 1. Analyse Critique des Tests Existants

Bien que `npm test` passe à 100 % en CI (`.github/workflows/ci.yml`), l'audit du contenu réel des 6 fichiers de test révèle des angles morts majeurs :

| Fichier de test | Nb de tests | Ce que la suite teste réellement | Limite critique identifiée |
| :--- | :--- | :--- | :--- |
| `tests/dateUtils.test.ts` | 6 | Fonctions pures `getFreshnessInfo` (`<1h`, `<6h`, `Hier`, `isMock`, date vide, date invalide). | Ne vérifie pas le rendu de `FreshnessBanner` ni l'affichage du champ obsolète `dispatch.timeAgo` sur les cartes. |
| `tests/filters.test.ts` | 4 | Fonction pure `buildGdeltQueryUrl` (agences, mot-clé simple, `sort=ToneDesc`). | Ne teste ni `FiltresView.tsx`, ni `FluxDirectView.tsx`, ni les filtres ignorés (`language`, `activeTopics`, `excludeThirdParty`, `manual`, `startDate`, `endDate`), ni le double appel `useEffect` de `App.tsx`. |
| `tests/gdeltNormalizer.test.ts` | 13 | Fonctions pures d'extraction de domaine, anti-spoofing, classement `other`, `parseGdeltDate`, `calculateSha256`, `normalizeGdeltArticle`. | Bonne couverture unitaire sur les fonctions pures ; aucune validation sur le rendu réel dans `DetailView` ou `JsonInspectorModal`. |
| `tests/gdeltService.test.ts` | 7 | `fetchLiveGdeltDispatches` avec **`customFetch` entièrement simulé (`mockFetch`)**. | **Aucun test réseau réel** contre `server.ts` (`/api/gdelt`), Vite proxy ou `api.gdeltproject.org` ; ne teste pas non plus le partage d'`AbortController` entre proxy et direct. |
| `tests/modeSeparation.test.ts` | 7 | **Réimplémentation inline** de 3 fonctions locales (`computeActiveDispatches`, `computeCurrentDispatch`, `computeFavoritesPool`) copiées dans le fichier de test. | **Ne teste pas `src/App.tsx` !** Passe donc totalement à côté du bug réel de fuite `demo → cachedDispatches` via `handleToggleFavorite` (`App.tsx:144-154`) et de l'initialisation `selectedDispatchId` (`App.tsx:39`). |
| `tests/storage.test.ts` | 8 | Fonctions pures `sanitizeUrl`, `calculateStorageSize` et `getStoredFavorites()` dans Node.js (`typeof window === 'undefined'`). | **Ne teste ni `localStorage` réel ni `indexedDB.ts`** (court-circuités en environnement Node sans DOM), ni `exportFavoritesAsJson`, ni `toggleFavorite`. |

**Conclusion sur la suite actuelle :** Zéro test de composant React (`@testing-library/react` absent), zéro test DOM/IndexedDB (`fake-indexeddb` / `jsdom` absents), zéro test HTTP du serveur Express `server.ts`, zéro test Service Worker, et zéro test E2E Playwright. **La réussite CI (`45/45`) ne prouve pas le bon fonctionnement de l'application réelle.**

---

## 2. Tableau Priorisé des Tests Manquants (Intégration & E2E Playwright)

| Objectif | Scénario | Résultat attendu | Risque couvert | Priorité |
| :--- | :--- | :--- | :--- | :--- |
| **Vérifier le rendu réel `App.tsx` et l'étanchéité inter-modes** | En navigateur (Playwright) : démarrer en Mode Démo, épingler une dépêche `isMock: true`, puis basculer en Mode Direct (`live`) et en Mode Hors-Ligne (`isOffline`). | Les dépêches `isMock: true` ne doivent **jamais** apparaître dans `FluxDirectView` hors-ligne ni être mélangées sans séparation dans `FavorisView` ; aucun crash si flux direct vide. | Fuite de données fictives dans les vues réelles et hors-ligne (`App.tsx:144-154, 225`). | **Critique** |
| **Vérifier la chaîne `FiltresView` → `App.tsx` → requête réseau unique** | Saisir un mot-clé de 8 lettres (`"inflation"`), cocher/décocher une agence, changer la langue, `excludeThirdParty`, les dates et la fenêtre temporelle, puis cliquer sur `Appliquer les filtres`. | Une seule requête `/api/gdelt` correctement debouncée et formatée est émise ; aucun faux statut `concurrence` / `429` généré par double appel `useEffect`. | Double appel `App.tsx:137-141` + `308-313` et contrôles déconnectés dans `FiltresView.tsx`. | **Critique** |
| **Tester le proxy `server.ts` et la future fonction Cloudflare `functions/api/gdelt.ts` bout en bout** | Démarrer `server.ts` (ou `wrangler pages dev`) avec un serveur amont GDELT simulé localement (cas `200 OK`, `429`, `504` timeout, HTML invalide) puis tester depuis le navigateur. | Le premier appel retourne `X-Cache-Status: MISS`, le second identique sous 60s retourne `HIT` sans solliciter l'amont ; l'UI affiche correctement articles, alerte `429` ou erreur `504`. | Défaillance silencieuse en production Cloudflare Pages / proxy Node non testé sur cas `200`/`429`. | **Critique** |
| **Vérifier les tris & fenêtres rapides de `FluxDirectView`** | Charger plusieurs dépêches de dates différentes dans `FluxDirectView`, cliquer sur `Pertinence`, `Plus récentes`, `7j`, `30j`, et filtrer une source `other`. | L'ordre des cartes et le nombre d'éléments affichés changent réellement conformément aux critères sélectionnés. | Boutons décoratifs sans effet (`FluxDirectView.tsx:34-60, 374-413`). | **Haute** |
| **Valider la persistance réelle IndexedDB & synchronisation `localStorage`** | Ajouter/retirer des favoris en mode live, recharger la page (`page.reload()`), vider IndexedDB via DevTools/script, recharger, puis tester `Vider le cache`. | L'état React et les compteurs `Header`/`BottomNav`/`FavorisView` restent strictement cohérents après rechargement et suppression, sans IDs fantômes. | Split-brain `localStorage` ↔ `IndexedDB` et écart compteur favoris. | **Critique** |
| **Vérifier le fonctionnement réel du Service Worker et du mode hors-ligne complet** | Visiter l'app servie en prod (`dist/`), attendre `navigator.serviceWorker.ready`, couper le réseau (`context.setOffline(true)`), recharger la page et naviguer vers `Favoris` et `DetailView`. | La coquille applicative, les bundles JS/CSS de `dist/assets/` et les articles mis en cache se chargent sans erreur console ni écran blanc. | Échec hors-ligne réel car `sw.js:7-13` ne précache pas les bundles hashés Vite. | **Haute** |
| **Auditer les modales et boutons d'action (`JsonInspectorModal`, `DetailView`, `FavorisView`)** | Ouvrir `JsonInspectorModal` sur une dépêche GDELT sans `sentimentScore`, modifier la recherche, cliquer `Retirer du cache` / `Re-valider` dans `DetailView`, et `Partager` / `Exporter JSON` dans `FavorisView`. | Aucun score inventé (`100`, `-0.42`, `800`) n'apparaît ; la recherche JSON filtre l'arbre ; la purge supprime réellement l'article d'IDB ; le partage copie un contenu valide ; aucune boîte `window.confirm` ne bloque en iframe. | Données fictives et boutons simulés trompant l'utilisateur en production. | **Haute** |
| **Vérifier l'écran `NetworkDiagnosticDrawer` et `AProposView` « Test en direct »** | Ouvrir le tiroir diagnostic et cliquer sur `Re-tester` / `TEST EN DIRECT` avec réseau actif puis réseau coupé / proxy `404`. | Les sondes reflètent de vraies mesures HTTP/SW/IDB (échec visible quand le réseau ou le proxy est coupé, pas un message statique `"12ms - SW Actif"`). | Fausse télémétrie codée en dur (`NetworkDiagnosticDrawer.tsx`, `AProposView.tsx`). | **Haute** |
