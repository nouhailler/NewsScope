# Audit Déploiement, Build & Compatibilité Cloudflare Pages

**Date d'audit :** 13 décembre 2026  
**Fichiers audités :** `package.json`, `package-lock.json`, `bun.lock`, `vite.config.ts`, `server.ts`, `src/services/gdeltService.ts`, `public/sw.js`, `public/manifest.webmanifest`, `docs/DEPLOYMENT.md`, `.github/workflows/ci.yml`.

---

## 1. Vérification du Build de Production (`npm run build`)

Commande exécutée le 13 décembre 2026 : `npm run build` (`vite build` avec Vite v8.3.5).

### Résultat brut du build
- **Statut :** Succès (`✓ built in 497ms`, code de sortie `0`).
- **Sortie générée dans `dist/` :**
  - `dist/index.html` : `2.02 kB` (`gzip: 0.88 kB`)
  - `dist/assets/index-9mqjlBSW.css` : `47.60 kB` (`gzip: 8.98 kB`)
  - `dist/assets/index-Cl9r5SBR.js` : **`699.11 kB`** (`gzip: 181.12 kB`)
  - `dist/manifest.webmanifest` : `682 B`
  - `dist/sw.js` : `2 354 B`
  - `dist/icon.svg` : `551 B`
  - `dist/icon-maskable.svg` : `637 B`

### Anomalies relevées au build & packaging
1. **Avertissement taille de bundle (> 500 kB) :** `index-Cl9r5SBR.js` atteint `699.11 kB` sans découpage par routes/modales (`manualChunks` ou `React.lazy`).
2. **Avertissement Vite native configLoader :** `vite.config.ts:11:27` utilise `__dirname` (`(!) Your Vite config uses features that are unsupported by configLoader: 'native'`).
3. **Dépendances inutilisées dans `package.json` :** `@google/genai` (`^2.4.0`), `lucide-react` (`^0.546.0`), `motion` (`^12.23.24`) et `dotenv` (`^17.2.3`) sont déclarés en `dependencies` sans aucun import dans `src/` ni `server.ts`.
4. **Dualité de lockfiles :** `bun.lock` (`30 952 B`) et `package-lock.json` (`63 555 B`) coexistent dans le dépôt. `npm ci --dry-run` réussit (`exit 0`), mais la présence de `bun.lock` peut prêter à confusion selon l'outil utilisé par la plateforme de build (Cloudflare Pages exécute `bun install` si `bun.lock` est détecté, ou `npm ci` selon la configuration).

---

## 2. Diagnostic Cloudflare Pages (Point Critique)

L'application annonce dans son UI (`AProposView.tsx:363-366, 392`, `NetworkDiagnosticDrawer.tsx:103, 286`, `AuditModal.tsx:78`) et sa documentation (`docs/DEPLOYMENT.md:54-84`) une architecture **Cloudflare Pages + Pages Functions**.

### Vérification réelle dans le dépôt
- **Répertoire `functions/` :** **ABSENT**.
- **Fichier `functions/api/gdelt.ts` (suggéré dans `docs/DEPLOYMENT.md:56`) :** **NON CRÉÉ** dans le dépôt.
- **Fichier `functions/api/news.ts` (affiché dans `AProposView.tsx:366` et `NetworkDiagnosticDrawer.tsx:103, 286`) :** **INEXISTANT** (et le client appelle `/api/gdelt`, jamais `/api/news`).
- **Fichiers `wrangler.toml`, `_routes.json`, `_redirects`, `_headers` :** **TOUS ABSENTS**.

### Conséquence exacte d'un déploiement Cloudflare Pages en l'état
Cloudflare Pages héberge uniquement les fichiers statiques de `dist/` et les fonctions placées dans `functions/`. **Cloudflare Pages n'exécute pas `server.ts` (Express Node.js).**

Si le dépôt actuel est déployé sur Cloudflare Pages (`Build command: npm run build`, `Output directory: dist`) :
1. L'interface statique, le manifeste PWA et le Mode Démo se chargent correctement.
2. En Mode Direct (`live`), le navigateur appelle `GET /api/gdelt?...`.
3. Cloudflare Pages ne trouvant ni fichier statique `/api/gdelt` ni fonction `functions/api/gdelt.ts`, **le fallback SPA ou le CDN retourne `404`** (ou `index.html` `200 OK` si un routage SPA capture `/api/*` ! **Point d'attention majeur :** si Cloudflare Pages sert `index.html` avec `200 OK` sur une route inconnue au lieu d'un `404`, `gdeltService.ts:135` ne déclenchera même pas le repli direct et échouera sur `INVALID_JSON` ! Sur Cloudflare Pages, en l'absence de `404.html` personnalisé, les chemins inconnus renvoient souvent `index.html` en `200 OK` en mode SPA !).
4. Si un `404` est bien renvoyé, `gdeltService.ts:161-201` bascule sur `https://api.gdeltproject.org/api/v2/doc/doc` en direct depuis le navigateur :
   - Comme vérifié lors de notre Probe 1 (`2026-12-13T19:59:47Z` avec `Origin: https://newsscope.pages.dev`), une réponse `429` de GDELT **ne renvoie aucun en-tête `Access-Control-Allow-Origin`**, provoquant un blocage CORS opaque côté navigateur.
   - Le flux en direct est donc **non fonctionnel en production Cloudflare Pages dans l'état actuel du dépôt**.

---

## 3. Audit Réel du Serveur Node.js / Express (`server.ts`)

Contrairement à Cloudflare Pages, un serveur Node.js autonome (`server.ts`) est implémenté pour un hébergement de type Cloud Run, VPS, Railway ou Render (`npm run build && npm start`).

### Test réel exécuté le 13 décembre 2026 sur `127.0.0.1:3999`
(`NODE_ENV=test`, `dist/` préalablement compilé par `npm run build`) :

| Route testée | Méthode | Statut observé | En-têtes clés observés | Corps / Comportement |
| :--- | :--- | :--- | :--- | :--- |
| `/` | `GET` | `200 OK` | `Content-Type: text/html; charset=UTF-8` | `dist/index.html` (2005 octets). |
| `/some/unknown/route` | `GET` | `200 OK` | `Content-Type: text/html; charset=UTF-8` | Fallback SPA fonctionnel (`app.get('*')`). |
| `/manifest.webmanifest` | `GET` | `200 OK` | `Content-Type: application/manifest+json` | Manifeste PWA servi proprement. |
| `/sw.js` | `GET` | `200 OK` | `Content-Type: application/javascript; charset=UTF-8` | Service Worker servi avec MIME JS valide. |
| `/api/gdelt` | `OPTIONS` | `200 OK` | `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, OPTIONS` | Preflight CORS valide. |
| `/api/gdelt?query=domainis%3Areuters.com&mode=artlist&maxrecords=5&format=json&timespan=24h` | `GET` | `504 Gateway Timeout` | `Access-Control-Allow-Origin: *`, `Content-Type: application/json; charset=utf-8` | `{"error":"Gateway Timeout vers GDELT","message":"This operation was aborted"}` après `10009 ms`. |

### Points faibles techniques identifiés sur `server.ts` & `public/sw.js`
1. **Concurrence et rate-limit sur `server.ts` :** `server.ts` ne sérialise pas les requêtes vers GDELT et n'applique aucun délai minimal de 5 s côté serveur (`responseCache` ne soulage que les URL strictement identiques ayant reçu `200 OK`). Deux utilisateurs interrogeant des mots-clés différents en < 5 s depuis la même instance déclencheront `429` côté GDELT.
2. **Asymétrie des timeouts (`8.5s` client vs `10s` serveur) :** Le client coupe à `8 500 ms` (`gdeltService.ts:120`), avant que `server.ts:51` n'atteigne son timeout de `10 000 ms`.
3. **Cache HIT non prouvé en production :** Sur réponse `504` (ou `429`), `server.ts:70` n'écrit pas en cache (comportement sain pour ne pas figer une erreur, mais un `200 OK` réel n'ayant pu être obtenu de GDELT le 13/12/2026, le chemin `X-Cache-Status: HIT` n'a pas été exercé en conditions réelles).
4. **Service Worker hors-ligne incomplet (`public/sw.js:7-13, 60-85`) :**
   - `STATIC_ASSETS` précache `/`, `/index.html`, `/icon.svg`, `/icon-maskable.svg`, `/manifest.webmanifest`, mais **ne précache pas les bundles JS/CSS générés par Vite (`dist/assets/index-*.js`, `dist/assets/index-*.css`)**. Si l'utilisateur installe puis passe hors-ligne avant que ces assets ne soient passés dans le cache dynamique, ou après un redéploiement modifiant les hash de fichiers, la page échoue à charger le JS applicatif.
   - Dans `sw.js:79-84`, si un fetch réseau non-`navigate` échoue hors-ligne, la promesse `.catch()` résout sur `undefined`, ce qui provoque une erreur `TypeError` dans `respondWith`.
   - Le préchargement des polices Google Fonts dans `index.html:18-19` dépend d'Internet au premier chargement (non précaché).
5. **Différence Vite dev (`vite.config.ts`) vs Production :**
   - `vite.config.ts:20-29` proxifie `/api/gdelt` uniquement lors de `npm run dev`.
   - En production sur serveur Node.js (`npm start`), c'est `server.ts` qui prend le relais.
   - En production sur Cloudflare Pages, **aucun proxy n'existe aujourd'hui**.

---

## 4. Verdict Cloudflare Pages

**Diagnostic net :** **Cloudflare Pages NON PRÊT POUR LA PRODUCTION LIVE.**  
- Seul un hébergement Node.js exécutant `server.ts` est aujourd'hui complet côté proxy, mais même sur `server.ts`, la connectivité réelle vers `api.gdeltproject.org` a expiré en `504` lors du test du 13/12/2026.  
- Pour un déploiement Cloudflare Pages réel du Mode Direct, la création et le test réel d'une fonction `functions/api/gdelt.ts` (plus `404.html` ou routage explicite évitant le catch-all SPA `200 OK` sur `/api/*`, ainsi que la suppression des références factices à `functions/api/news.ts`) sont indispensables.
