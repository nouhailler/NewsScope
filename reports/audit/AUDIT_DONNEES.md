# Audit des Données, du Stockage (IndexedDB / localStorage) & de la Provenance

**Date d'audit :** 13 décembre 2026  
**Fichiers audités :** `src/data/mockDispatches.ts`, `src/utils/indexedDB.ts`, `src/utils/storage.ts`, `src/App.tsx`, `src/components/FavorisView.tsx`, `src/components/DetailView.tsx`, `src/components/JsonInspectorModal.tsx`, `src/components/FluxDirectView.tsx`, `docs/PRIVACY.md`.

---

## 1. Classification Stricte des Catégories de Données

| Catégorie | Source réelle dans le code | État d'implémentation | Problèmes & confusions relevés |
| :--- | :--- | :--- | :--- |
| **Données réelles (Live)** | `liveDispatches` dans `App.tsx:43` alimenté par `fetchLiveGdeltDispatches` (`gdeltService.ts`). | Implémenté côté code ; **non validé en exécution réelle** le 13/12/2026 (GDELT 429 / timeouts). | Dans `JsonInspectorModal.tsx:47-83`, les métriques absentes sur GDELT `artlist` (`confidenceScore`, `sentimentScore`, `mediaVelocity`, `wordCount`) sont remplacées par des valeurs factices par défaut (`100`, `-0.42`, `142`, `800`). |
| **Données de démonstration** | `INITIAL_DISPATCHES` dans `src/data/mockDispatches.ts` (13 dépêches, toutes marquées `isMock: true`). | Correctement isolées en lecture pour `activeDispatches` en mode `demo`. | Contiennent des champs figés trompeurs (`timeAgo: 'Il y a 3 min'` sur dates `2025-03-30`), des `sha256` tronqués non valides (`88c2f10b7a...9f91a`), et **peuvent fuir vers le cache persistant** si mises en favori en mode Démo (`App.tsx:144-154`). |
| **Données en cache** | ObjectStore `dispatches` d'IndexedDB (`NewsScope_v1`, `src/utils/indexedDB.ts:15, 51-64, 82-96`), chargé dans `cachedDispatches` (`App.tsx:44`). | Écriture automatique de chaque article GDELT normalisé (`gdeltService.ts:300`) + écriture lors d'un ajout favori (`indexedDB.ts:121`). | **Aucune borne de taille ni TTL** (malgré les affirmations `"250 dernières dépêches"` dans `AProposView.tsx:350` et `"lru_expiry_days: 7"` dans `JsonInspectorModal.tsx:81`). Mélange cache de session et favoris épinglés. |
| **Données archivées** | **Inexistant** en tant que mécanisme distinct. | **`NON IMPLÉMENTÉ`** | `FavorisView.tsx:105` intitule les favoris `"{savedDispatches.length} dépêches archivées"` et `NetworkDiagnosticDrawer.tsx:207` parle d'`"Articles archivés"`. Il n'existe ni store `archives` dédié, ni workflow d'archivage distinct du cache/favoris. |

---

## 2. Audit du Stockage Local : Split-Brain `IndexedDB` vs `localStorage`

La documentation (`README.md:17`, `docs/IMPLEMENTATION_STATUS.md:18`, `src/App.tsx:143`) affirme qu'**IndexedDB (`NewsScope_v1`) est la source de vérité unique**. L'inspection du code démontre le contraire :

1. **Lecture initiale et initialisation d'état depuis `localStorage` (`App.tsx:40` & `storage.ts:57-92`) :**
   - `favorites` est initialisé par `getStoredFavorites()` (synchrone, depuis `localStorage` clé `newsscope_favorites_v1`).
   - `toggleFavorite` et `toggleFavoriteId` (`storage.ts:80-106`) lisent la liste courante depuis `getStoredFavorites()` (`localStorage`), pas depuis IndexedDB.
2. **Désynchronisation au démarrage (`App.tsx:74-87`) :**
   ```ts
   if (idbFavorites.length > 0) {
     setFavorites(idbFavorites);
     saveStoredFavorites(idbFavorites);
   }
   ```
   Si `idbFavorites` est vide (ex. IndexedDB effacée dans DevTools ou corrompue) mais que `localStorage` contient encore des IDs, `App.tsx` **conserve les IDs fantômes de `localStorage`** au lieu de se resynchroniser sur IndexedDB.
3. **Fuite critique `Mode Démo → Mode Direct / Hors-Ligne` (`App.tsx:144-154, 196-228`) :**
   - En mode `demo`, si l'utilisateur épingle une dépêche fictive (`isMock: true`), `handleToggleFavorite` appelle `toggleFavorite(id, target)` qui écrit la dépêche fictive dans IndexedDB (`STORE_DISPATCHES`) **et** l'ajoute dans `cachedDispatches` (`App.tsx:149-152`).
   - Lorsque l'utilisateur bascule ensuite en **Mode Direct (`live`)** ou **Mode Hors-Ligne (`isOffline: true`)** :
     - En mode hors-ligne (`App.tsx:197-200`), `activeDispatches` retourne `cachedDispatches`, affichant ainsi la dépêche fictive dans le flux hors-ligne !
     - En mode `live`, `allDispatchesPool` (`App.tsx:220-228`) fusionne `cachedDispatches`, mélangeant les favoris fictifs (`isMock: true`) dans `FavorisView` aux côtés des vraies dépêches GDELT !
   - De plus, `selectedDispatchId` est initialisé en dur à `'doc_reuters_88c2f1'` (`App.tsx:39`), même lorsque `getDataMode()` retourne `'live'`.
4. **Suppression incomplète lors du retrait d'un favori :**
   - `removeFavoriteFromIndexedDB(id)` (`indexedDB.ts:132-145`) supprime l'entrée de `STORE_FAVORITES`, mais **ne retire pas la dépêche de `STORE_DISPATCHES` ni de `cachedDispatches`**.
   - Dans `DetailView.tsx:568`, le bouton `Retirer du cache` (`setIsPurged(!isPurged)`) ne fait que basculer un booléen visuel local React sans appeler aucune fonction de `indexedDB.ts` ou `storage.ts`.
5. **Écart de comptage entre badge global et vue Favoris :**
   - `Header` et `BottomNav` affichent `favorites.length` (tous les IDs enregistrés dans `localStorage`).
   - `FavorisView.tsx:32` affiche `allDispatches.filter(d => favoriteIds.includes(d.id))`. Si un ID de `demo` reste dans `favorites` sans être dans `cachedDispatches`, le badge indique `1` alors que la vue Favoris en mode `live` affiche `0` (« Aucun favori enregistré »).
6. **Estimation artificielle de taille mémoire (`storage.ts:113-118`) :**
   - `calculateStorageSize` applique une formule forfaitaire (`count * 3400 + 1024`) au lieu de mesurer `JSON.stringify(dispatches).length` ou `navigator.storage.estimate()`.
7. **Incohérences UI dans `FavorisView.tsx` :**
   - Ligne `295` : affiche le nom fictif `newsscope-export-YYYY-MM-DD.json` alors que `storage.ts:153` télécharge `newsscope-favoris-YYYY-MM-DD.json`.
   - Ligne `317` : le bouton `Partager` après export affiche le toast `"Archive JSON partagée dans le presse-papier"` sans écrire dans `navigator.clipboard`.
   - Ligne `528` : affiche `Schéma DB : NewsScope_v1.4.2` alors que la base créée est `NewsScope_v1` (version `1`).
   - Lignes `256` et `532` : utilisent `window.confirm()`, bloqué ou problématique en contexte iframe/PWA.

---

## 3. Audit de Provenance & Transparence Éditoriale

- **Points conformes :**
  - `gdeltNormalizer.ts` identifie strictement `reuters.com`, `bloomberg.com` et `afp.com` (et leurs sous-domaines légitimes) et classe tout autre domaine en `other` avec `isThirdPartyMention: true` et `sourceDomain` authentique.
  - `DetailView.tsx:446-491` affiche honnêtement `"Score : Non fourni par GDELT artlist"`, `"Non mesuré"` et `"Indisponible"` lorsque ces champs valent `undefined`.
- **Régression et défauts restants :**
  1. **`FluxDirectView.tsx:668-673` :** En pied de carte, le domaine source est calculé par :
     `dispatch.thirdPartySource || (dispatch.agency === 'reuters' ? 'reuters.com' : dispatch.agency === 'bloomberg' ? 'bloomberg.com' : 'afp.com')`
     → Si une dépêche a `agency === 'aie'` (présente dans `mockDispatches.ts:309`) ou `agency === 'other'` sans `thirdPartySource` défini, **elle affiche à tort `'afp.com'`** (contrairement à `DetailView.tsx:55-63` qui utilise `dispatch.sourceDomain` et `'domaine-inconnu'`).
  2. **Absence de filtre pour `other` / `aie` :** Ni `FluxDirectView.tsx:38-43` ni `FavorisView.tsx:34-39` ne comptent ou ne proposent de puce pour les dépêches `other` (pourtant créées par `gdeltNormalizer.ts:326` pour toutes les sources tierces GDELT) ou `aie`.
  3. **`JsonInspectorModal.tsx:55` :** Réintroduit l'ancienne régression `dispatch?.agency === 'reuters' ? 'reuters.com' : 'bloomberg.com'`, attribuant `bloomberg.com` aux dépêches `afp` et `other`.
  4. **Ouverture du lien original :** `DetailView.tsx:390` et `FavorisView.tsx:462` utilisent `href={dispatch.canonicalUrl}` (URL brute potentiellement porteuse de traceurs) au lieu de `cleanedUrl`.
