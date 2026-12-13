# Audit Technique — Connecteur GDELT DOC 2.0 & Normalisation

**Date d'exécution des sondes réelles :** 13 décembre 2026 (19:59:47 UTC à 20:02:08 UTC)  
**Fichiers audités :** `src/services/gdeltService.ts`, `src/services/gdeltNormalizer.ts`, `src/App.tsx`, `src/components/FiltresView.tsx`, `src/components/FluxDirectView.tsx`, `server.ts`, `vite.config.ts`, `scripts/feasibility-check.mjs`, `reports/feasibility-latest.json`.

---

## 1. Architecture de Requête Réelle vs Interface Utilisateur

### A. URL et paramètres effectivement émis (`buildGdeltQueryUrl`)
Dans `src/services/gdeltService.ts:36-68`, l'URL générée est :
- **Base :** `/api/gdelt` (prioritaire) puis repli sur `https://api.gdeltproject.org/api/v2/doc/doc` si `/api/gdelt` renvoie `404` ou lève une exception non-`AbortError` (`gdeltService.ts:127-202`).
- **Paramètres réellement transmis :**
  - `query` : `(domainis:reuters.com OR domainis:bloomberg.com OR domainis:afp.com)` (selon `filters.agencies`, sinon `domainis:*`), suivi éventuellement de ` AND ("<keyword>")`
  - `mode=artlist`
  - `maxrecords=<batchLimit>` (25 par défaut dans `App.tsx:68`)
  - `format=json`
  - `sort=DateDesc` (`recent`) ou `ToneDesc` (`relevance`)
  - `timespan=<timeWindow>` (`24h` par défaut)

### B. Écarts graves entre les filtres affichés et la requête envoyée

| Contrôle UI | Fichier & Ligne | Comportement attendu par l'utilisateur | Comportement réel constaté dans le code |
| :--- | :--- | :--- | :--- |
| Tri / Fenêtre temporelle rapides (`Plus récentes`, `Pertinence`, `24h`, `7j`, `30j`) | `src/components/FluxDirectView.tsx:34-60, 374-413` | Trier ou filtrer les dépêches affichées / relancer une requête. | États locaux React purement visuels ; **jamais lus** par `filteredDispatches` ni transmis à `App.tsx`. |
| Aperçu Payload API GDELT 2.0 | `src/components/FiltresView.tsx:84-87` | Refléter exactement la requête envoyée. | Si `keyword` est vide, l'aperçu affiche `AND ("taux BCE" OR "semi-conducteurs")`, alors que `buildGdeltQueryUrl` n'envoie aucun mot-clé par défaut. |
| Fenêtre `Manuel` + `Date Début` / `Date Fin` | `src/components/FiltresView.tsx:371, 402-426` | Saisir une plage ISO personnalisée (`startdatetime`/`enddatetime`). | Champs figés en `<span>` non éditables (`2025-03-26 00:00` / `2025-03-27 15:42`) ; si `Manuel` est cliqué, `buildGdeltQueryUrl` envoie `timespan=manual` à GDELT. |
| Exclure rediffusions & mentions tierces (`excludeThirdParty`) | `src/components/FiltresView.tsx:235-265` | Masquer les articles `isThirdPartyMention` ou les exclure de la requête. | Met à jour le state mais **n'est consommé nulle part** (`App.tsx`, `FluxDirectView.tsx`, `gdeltService.ts`). |
| Faisceaux d'intérêt (`activeTopics`), Langues (`FR/EN/ALL`) | `src/components/FiltresView.tsx:329-352, 496-524` | Ajouter des thèmes ou filtrer par `sourcelang:french` / `english`. | Met à jour le state uniquement ; **complètement ignoré** par `gdeltService.ts` et par le filtrage local. |
| Bouton `Rétablir` vs état initial | `src/components/FiltresView.tsx:68` vs `App.tsx:68` | Restaurer les valeurs par défaut. | `handleReset` fixe `batchLimit: 50` au lieu de `25` dans `App.tsx`. |

---

## 2. Anomalie Critique de Double Appel & Concurrence dans `App.tsx`

Dans `src/App.tsx`:
1. `useEffect` (lignes `137-141`) dépend de `[dataMode, isOffline, executeLiveFetch, filters]`.
2. Dans `FiltresView` (lignes `308-313`), `onUpdateFilters` appelle `setFilters(updated)` **et** `executeLiveFetch(updated)` immédiatement.
3. À chaque modification d'un filtre (y compris **chaque caractère saisi** dans le champ `keyword` de `FiltresView.tsx:290-294` sans debounce), deux appels sont déclenchés quasi simultanément :
   - L'appel issu de `onUpdateFilters` pose `isRequestInProgress = true`.
   - L'appel issu de `useEffect` (déclenché par `filters`) est immédiatement rejeté par le verrou anti-concurrence (`Une requête vers GDELT est déjà en cours d’exécution`), ce qui **écrase `liveState.lastError`** dans le bandeau d'en-tête.
   - La frappe du caractère suivant 500 ms plus tard déclenche le cooldown local `429` (`MIN_COOLDOWN_MS = 5000`).

---

## 3. Résultats des Tests Réels contre l'API GDELT DOC 2.0

### A. Campagne de sondes directes exécutées durant cet audit (13 décembre 2026)
Toutes les requêtes ont respecté un intervalle `>= 6 secondes` entre elles et incluaient l'en-tête `Origin: https://newsscope.pages.dev` pour observer le comportement CORS réel.

| Sonde | Horodatage (UTC) | URL / Paramètres | Statut HTTP | Latence | En-tête CORS (`Access-Control-Allow-Origin`) | Corps / Articles | Observation technique |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Probe 1** (`MultiAgency_24h`) | `2026-12-13T19:59:47.235Z` | `?query=(domainis:reuters.com OR domainis:bloomberg.com OR domainis:afp.com)&mode=artlist&maxrecords=10&format=json&sort=DateDesc&timespan=24h` | **`429`** | `7149 ms` | **`null` (absent)** | Texte brut (444 octets) : `"Please limit requests to one every 5 seconds..."` (0 article, `JSON.parse` échoue). | Limitation de débit par IP partagée et **absence totale d'en-tête CORS** sur réponse 429 (provoquant un échec CORS opaque côté navigateur). |
| **Probe 2** (`Keywords_7d`) | `2026-12-13T20:00:00.393Z` | `?query=(domainis:reuters.com OR domainis:bloomberg.com) AND ("ECB" OR "Fed")&mode=artlist&maxrecords=5&format=json&sort=DateDesc&timespan=7d` | Aucun (`TimeoutError`) | `8504 ms` | N/A | Aucun (`AbortSignal.timeout(8500)` déclenché). | Temps de réponse GDELT supérieur au timeout de 8,5 s configuré dans `gdeltService.ts:120`. |
| **Probe 3** (`EmptyQuery`, timeout 15s) | `2026-12-13T20:00:47.101Z` | `?query=domainis:reuters.com AND ("zzznonexistentquerytoken98765xyz")&mode=artlist&maxrecords=5&format=json&timespan=24h` | Aucun (`TypeError: fetch failed`) | `10520 ms` | N/A | Échec transport réseau avant réception HTTP. | Connexion coupée / timeout transport depuis l'environnement d'exécution. |
| **Probe 4** (`SingleDomain`, timeout 15s) | `2026-12-13T20:01:04.623Z` | `?query=domainis:reuters.com&mode=artlist&maxrecords=5&format=json&timespan=24h` | Aucun (`TypeError: fetch failed`) | `13616 ms` | N/A | Échec transport réseau. | Confirme l'instabilité / latence >10 s de `api.gdeltproject.org` depuis cette IP. |
| **Probe 5** (`server.ts` `/api/gdelt` local) | `2026-12-13T20:01:24Z` | `GET http://127.0.0.1:3999/api/gdelt?query=domainis%3Areuters.com&mode=artlist&maxrecords=5&format=json&timespan=24h` | **`504`** (depuis `server.ts`) | `10009 ms` | `*` (injecté par Express) | `{"error":"Gateway Timeout vers GDELT","message":"This operation was aborted"}` | Le proxy `server.ts` gère proprement la coupure à 10 s et injecte CORS, mais l'amont GDELT n'a pas répondu dans les 10 s. |
| **Probe 6** (`curl -i --max-time 12`) | `2026-12-13T20:01:54Z` | `https://api.gdeltproject.org/api/v2/doc/doc?query=domainis%3Areuters.com&mode=artlist&maxrecords=3&format=json&timespan=7d` | Timeout (`exit 28`) | `12001 ms` | N/A | Tunnel HTTP CONNECT établi (`200 Connection established`), aucune réponse HTTP de GDELT sous 12 s. | Confirme un blocage / délai amont indépendant de Node.js `fetch`. |

### B. Cohérence avec le rapport historique du dépôt
Dans `reports/feasibility-latest.json` (généré le `2026-10-28T11:12:36Z` par `scripts/feasibility-check.mjs`), les 3 sondes (`afp.com`, `reuters.com`, `bloomberg.com`) avaient déjà retourné **3/3 HTTP 429** (9 683 ms à 11 200 ms) et **0 article récupéré**.  
Ainsi, à la date de cet audit, **aucune récupération réelle 200 OK d'articles GDELT n'a pu être démontrée en exécution réelle dans cet environnement**.

---

## 4. Audit de la Chaîne de Traitement & Gestion des Erreurs

### A. Points positifs réels vérifiés dans le code
- **Gestion HTTP explicite (`gdeltService.ts:223-281`) :** HTTP `429` lit le corps texte explicatif, `404`/`5xx` sont typés distinctement (`NOT_FOUND`, `SERVER_ERROR`), le parsing JSON est protégé dans `try/catch` (`INVALID_JSON`), et `articles = []` remonte `EMPTY` sans basculer sur les données de démonstration.
- **Repli `404` proxy → direct (`gdeltService.ts:135-202`) :** Détecte correctement un statut `404` sur `/api/gdelt` (contrairement à une supposition naïve d'exception réseau) avant de tenter l'appel direct.
- **Normalizer strict (`gdeltNormalizer.ts:159-413`) :**
  - Validation canonique des domaines via `URL.hostname` + `isLegitimateAgencyDomain` (rejetant `reuters.com.example.org`, `fake-bloomberg.com`).
  - Reclassement des domaines inconnus en `'other'` (`isThirdPartyMention: true`), jamais en `'afp'`.
  - Hachage `SHA-256` réel FIPS 180-4 sur `rawUrl::title` et rejet des articles sans URL HTTP/HTTPS valide.
  - Validation des dates `YYYYMMDDTHHMMSSZ` / `YYYYMMDDHHMMSS` sans repli vers `Date.now()`.

### B. Failles et désalignements détectés
1. **Désalignement timeout client vs proxy :** `gdeltService.ts:120` coupe à `8 500 ms` alors que `server.ts:51` coupe à `10 000 ms`. En pratique, face à un GDELT lent (>8,5 s), le navigateur annule la requête côté client (`TIMEOUT`) avant que le proxy ne puisse renvoyer son `504` JSON ou mettre en cache.
2. **Partage d'un même `AbortController` entre tentative proxy et repli direct (`gdeltService.ts:119-170`) :** Si le proxy met 4 s à répondre `404` (ou échoue lentement), il ne reste plus que 4,5 s pour l'appel direct GDELT.
3. **Contamination des métriques réelles dans `JsonInspectorModal.tsx:47-83` :** Lorsqu'un article réel GDELT (dont `confidenceScore`, `sentimentScore`, `mediaVelocity` et `wordCount` sont `undefined`) est inspecté dans `JsonInspectorModal`, ce composant réinjecte des valeurs fictives (`100`, `-0.42`, `142`, `800`) et attribue `bloomberg.com` à tout article non-`reuters` (`afp` et `other` compris).
4. **Absence de cooldown côté `server.ts` :** Le proxy Node.js met en cache uniquement les réponses `upstream.ok` (60 s), mais ne limite pas la cadence de requêtes distinctes vers GDELT (1 req / 5 s) et ne met pas en cache négatif un `429` avec `Retry-After`, exposant tous les utilisateurs d'une même instance serveur au `429` global par IP.
