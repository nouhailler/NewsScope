# Provenance, Isolation & Cycle de Vie des Données — NewsScope Wire (V2)

## 1. Typologie des Provenances (`DataProvenance`)

Chaque dépêche manipulée par NewsScope Wire porte deux marqueurs explicites définis dans `src/types/index.ts` :

- `isMock: boolean` — `true` uniquement pour les données synthétiques de démonstration (`src/data/mockDispatches.ts`).
- `provenance: 'live' | 'cache' | 'archive' | 'demo'` :

| Provenance | Origine | Stockage IndexedDB | Expiration / Éviction | Règle d'affichage |
| :--- | :--- | :--- | :--- | :--- |
| **`live`** | Réponse JSON `200 OK` de GDELT DOC 2.0 via `/api/gdelt` (ou repli direct) | Mise en cache automatique en arrière-plan dans `dispatches` | Temporelle (`24 h` max en cache) | Affichée uniquement en mode **Flux Direct** en ligne. |
| **`cache`** | Dépêches `live` précédemment consultées dans les 24 dernières heures | Store `dispatches` (`NewsScope_v1` v2) | TTL **24 h** + borne LRU **250 entrées** | Accessible en mode **Hors-Ligne** et dans l'onglet **Cache 24h** de `FavorisView`. |
| **`archive`** | Dépêches `live`/`cache` explicitement archivées ou mises en favori réel | Store `archives` (`NewsScope_v1` v2) | **Aucune expiration automatique** (purge manuelle uniquement) | Accessible en mode **Hors-Ligne** et dans les onglets **Favoris** / **Archives**. |
| **`demo`** | Jeu fictif statique (`src/data/mockDispatches.ts`) | Identifiants épinglés dans `demo_favorites` uniquement | Jamais écrit dans `dispatches`, `archives` ni `favorites` | Affichée **exclusivement** lorsque le mode **Démo** est activé en ligne. |

---

## 2. Garanties d'Isolation Stricte

1. **Verrou au niveau IndexedDB (`src/utils/indexedDB.ts`) :**
   - `saveCacheBatchToIndexedDB`, `saveDispatchToIndexedDB` et `archiveDispatchInIndexedDB` rejettent immédiatement toute dépêche ayant `isMock === true` ou `provenance === 'demo'`.
   - `toggleRealFavorite` et `saveFavoriteToIndexedDB` rejettent tout identifiant de démonstration (`doc_*` ou dépêche marquée `isMock`).
2. **Migration non destructive v1 → v2 :**
   - Lors de l'ouverture de `NewsScope_v1` en version `2`, les éventuelles dépêches `isMock` et favoris `doc_*` hérités d'une installation v1 sont déplacés/nettoyés hors des stores réels afin d'éliminer toute contamination rétroactive en mode `offline` ou `live`.
3. **Verrou au niveau UI (`src/App.tsx`, `DetailView.tsx`, `FavorisView.tsx`) :**
   - Aucune vue `live` ou `offline` ne bascule vers `INITIAL_DISPATCHES` lorsque le flux ou le cache est vide.
   - En cas d'erreur réseau ou `429` après un chargement réussi, les dépêches réelles déjà reçues restent affichées avec bannière d'erreur non destructive ; si GDELT répond `200 OK` avec 0 article, la liste affichée est vidée et l'état vide explicite apparaît.
   - Les favoris affichés en mode `demo` proviennent de `demoFavorites`, tandis que les modes `live` et `offline` lisent exclusivement `realFavorites`.

---

## 3. Hygiène d'URL & Vérification Cryptographique

- **Nettoyage déterministe (`sanitizeUrl`) :** Supprime les paramètres d'attribution (`utm_*`, `fbclid`, `gclid`, `cmpid`, `taid`, `ref`, `source`, `igshid`) tout en conservant les paramètres éditoriaux légitimes. Tous les liens sortants UI utilisent `cleanedUrl || canonicalUrl`.
- **Empreinte SHA-256 (`calculateSha256`) :** Calculée selon FIPS 180-4 sur les octets UTF-8 de `${cleanedUrl}::${title}` et vérifiable en direct dans `DetailView` et `JsonInspectorModal`.
