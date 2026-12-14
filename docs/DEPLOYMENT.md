# Guide de Déploiement & Configuration de Production — NewsScope Wire (V2)

## 1. Vue d'Ensemble des Cibles de Déploiement

NewsScope Wire V2 supporte nativement deux architectures de production équivalentes partageant le même contrat `/api/gdelt` (`shared/gdeltProxy.ts`) :

1. **Cloudflare Pages + Pages Functions (Cible Edge recommandée pour hébergement statique + API) :**
   - Fichiers statiques générés dans `dist/` via `npm run build`.
   - Fonction Edge prête à l'emploi dans `functions/api/gdelt.ts`.
   - Configuration de routage dans `public/_routes.json` (copié dans `dist/_routes.json` au build) et `wrangler.toml` (`pages_build_output_dir = "dist"`).
2. **Architecture Full-Stack Node.js (`server.ts` sur VPS / Docker / Cloud Run) :**
   - Serveur Express servant `dist/` et le proxy `/api/gdelt` sur le port `3000` (ou `process.env.PORT`).
3. **Hébergement statique pur sans fonction serveur :**
   - Déconseillé pour le flux en direct : sans `/api/gdelt`, le client bascule vers `https://api.gdeltproject.org/api/v2/doc/doc`, qui est généralement bloqué par la politique CORS des navigateurs ou limité par IP. Le mode hors-ligne et le mode démonstration restent pleinement utilisables.

---

## 2. Déploiement sur Cloudflare Pages

### A. Fichiers de configuration inclus dans le dépôt

- **`wrangler.toml` :**
  - `name = "newsscope-wire"`
  - `compatibility_date = "2026-10-01"`
  - `pages_build_output_dir = "dist"`
- **`public/_routes.json` :**
  - `include: ["/api/*"]`, `exclude: []` — garantit que toutes les requêtes `/api/*` passent par Cloudflare Pages Functions et ne retombent jamais sur le fallback SPA `index.html`.
- **`functions/api/gdelt.ts` :**
  - Gère `OPTIONS` (CORS preflight `204`) et `GET /api/gdelt`.
  - Valide les paramètres via `buildValidatedGdeltTargetUrl`.
  - Utilise `caches.default` (TTL 60 s, `X-Cache-Status: HIT|MISS`) uniquement sur réponses JSON `200 OK` valides.
  - Applique un timeout amont de 20 s (`HTTP 504` structuré) et transmet fidèlement `429` + `Retry-After`.
  - Ajoute l'en-tête de diagnostic `X-Proxy-Engine: cloudflare-pages-function`.
  - Peut passer par un relais à IP propre (`GDELT_RELAY_URL` / `GDELT_RELAY_TOKEN`, voir §3 bis).

### B. Commandes de validation et déploiement Cloudflare

```bash
# 1. Installation reproductible, typage, tests et build
npm ci
npm run lint
npm test
npm run build

# 2. Test local complet avec l'émulateur Cloudflare Pages + Functions
npx wrangler pages dev dist

# 3. Vérification de la route proxy locale (port par défaut 8788)
curl -i "http://127.0.0.1:8788/api/gdelt?query=domain:lemonde.fr&mode=artlist&maxrecords=5&format=json"

# 4. Déploiement en production Cloudflare Pages
npx wrangler pages deploy dist --project-name=newsscope-wire
```

> **Configuration dans le dashboard Cloudflare Pages :**  
> Build command : `npm run build` · Build output directory : `dist` · Node.js compatibility : non requise pour `functions/api/gdelt.ts` (API Web standard uniquement).

---

## 3. Déploiement Full-Stack Node.js (`server.ts`)

```bash
# 1. Compilation et validation
npm ci
npm run lint
npm test
npm run build

# 2. Démarrage du serveur Express de production
npm start
```

### Fonctionnalités de `server.ts`

- **Proxy `/api/gdelt` :** Validation via `shared/gdeltProxy.ts`, cache mémoire (TTL 60 s), file d'attente amont 1 requête / 5 s (attente ≤ 15 s, sinon `429` + `X-Cache-Status: BYPASS`), fusion des requêtes identiques, timeout `AbortController` à 20 s, vérification JSON avant cache, gestion `429` + `Retry-After`, en-tête `X-Proxy-Engine: node-express`.
- **Sécurité des routes API inconnues :** Toute requête `GET /api/*` inconnue retourne `404` JSON (`{ "error": "Route API introuvable" }`) et jamais `index.html`.
- **Mode relais :** avec `RELAY_TOKEN` défini, `/api/gdelt` exige l'en-tête `X-NewsScope-Relay-Token` (sinon `401`) — voir §3 bis. Un `Dockerfile` est fourni.
- **Import sûr en test :** `app.listen()` n'est déclenché que si `server.ts` est exécuté en point d'entrée principal (`isMainModule`) hors `NODE_ENV=test`.

---

## 3 bis. Relais GDELT à IP propre (Cloudflare Pages + petit serveur)

### Pourquoi

GDELT limite le débit **par adresse IP** (environ une requête toutes les 5 s) et répond `429 Too Many Requests` au-delà. Les requêtes d'une fonction Cloudflare partent d'adresses IP **partagées** avec de nombreux autres sites : elles peuvent être limitées à cause du trafic des autres. Le même phénomène a été observé depuis un conteneur cloud à IP partagée (429 systématiques, même en espaçant les requêtes). Que cela se produise sur Cloudflare est `À vérifier` après déploiement.

Le mode relais garde Cloudflare pour servir le site, mais la fonction `/api/gdelt` transmet la requête (déjà validée) à **un serveur NewsScope (`server.ts`) installé sur une machine ayant sa propre adresse IP** (VPS, serveur à domicile…). Seul ce serveur contacte GDELT, et sa file d'attente (1 requête / 5 s) s'applique alors à **tout** le trafic du site.

```text
Navigateur ──► Cloudflare Pages /api/gdelt ──(X-NewsScope-Relay-Token)──► server.ts (IP propre) ──► GDELT
```

> Une plateforme d'hébergement dont l'IP de sortie est elle aussi partagée (certains PaaS) n'apporte rien : il faut une IP réservée à ce serveur.

### Variables

| Où | Variable | Rôle |
| :--- | :--- | :--- |
| Serveur relais | `RELAY_TOKEN` | Jeton partagé. Si défini, `/api/gdelt` refuse (`401`) toute requête sans l'en-tête `X-NewsScope-Relay-Token` correspondant. |
| Serveur relais | `PORT` | Port d'écoute (défaut `3000`). |
| Projet Cloudflare Pages | `GDELT_RELAY_URL` | Adresse de base du relais, ex. `https://relais.mondomaine.fr` (HTTPS recommandé). |
| Projet Cloudflare Pages | `GDELT_RELAY_TOKEN` | Même valeur que `RELAY_TOKEN`, à déclarer comme **secret** (chiffré). |

Le relais n'est utilisé que si `GDELT_RELAY_URL` **et** `GDELT_RELAY_TOKEN` sont définis ; sinon la fonction appelle GDELT directement. L'en-tête de réponse `X-Upstream` vaut `relay` ou `direct`.

> En mode relais (`RELAY_TOKEN` défini), le site servi par ce serveur lui-même ne peut plus utiliser son propre `/api/gdelt` (le navigateur n'a pas le jeton) : ce serveur est réservé à Cloudflare.

### Mise en place

```bash
# 1. Générer un jeton (à garder secret)
openssl rand -hex 32

# 2. Sur la machine relais (Docker installé), depuis le dépôt
docker build -t newsscope .
docker run -d --restart unless-stopped -p 3000:3000 -e RELAY_TOKEN=<jeton> --name newsscope-relay newsscope

# Sans Docker : npm ci && npm run build && RELAY_TOKEN=<jeton> npm start

# 3. Vérifier (401 attendu sans jeton, 200 avec)
curl -i "http://<ip-du-relais>:3000/api/gdelt?query=ukraine"
curl -i -H "X-NewsScope-Relay-Token: <jeton>" "http://<ip-du-relais>:3000/api/gdelt?query=ukraine"

# 4. Côté Cloudflare Pages
npx wrangler pages secret put GDELT_RELAY_TOKEN --project-name=newsscope-wire
#    puis GDELT_RELAY_URL dans Settings → Variables and Secrets, et redéployer
```

Mettre le relais derrière HTTPS (reverse proxy Caddy/Nginx, ou Cloudflare Tunnel) pour que le jeton ne circule pas en clair.

### Erreurs propres au relais

| Situation | Réponse de `/api/gdelt` (Cloudflare) |
| :--- | :--- |
| Jeton différent entre Cloudflare et le relais | `502` « Relais GDELT : jeton refusé » |
| Relais injoignable | `502` « Bad Gateway vers le relais GDELT » |
| Relais trop lent (> 25 s) | `504` « Gateway Timeout vers le relais GDELT » |
| Le relais ne renvoie pas du JSON | `502` « Réponse du relais invalide » |
| GDELT limite le relais | `429` + `Retry-After` relayés tels quels |

---

## 4. Développement Local (Vite)

En développement (`npm run dev`), un plugin de `vite.config.ts` sert `/api/gdelt` avec le même cœur de proxy que `server.ts` (`shared/gdeltProxyCore.ts` : validation, file d'attente, cache 60 s, réparation du JSON GDELT). En production, `functions/api/gdelt.ts` ou `server.ts` prend le relais.

---

## 5. Matrice des Erreurs Réseau Gérées

| Catégorie | Code / Détection | Comportement Client (`gdeltService.ts`) |
| :--- | :--- | :--- |
| **`RATE_LIMIT`** | HTTP `429`, texte GDELT « Please limit requests… », ou cooldown local (< 5 s) | Les actions utilisateur attendent la fin du cooldown (≤ 12 s) ; au-delà, respecte `Retry-After` et conserve les dépêches déjà affichées. |
| **`QUERY_REJECTED`** | HTTP `400` du proxy (message texte GDELT relayé) | Affiche le message GDELT et invite à simplifier les mots-clés. |
| **`TIMEOUT`** | `AbortError` (> 40 s client ou `504` proxy après 20 s) | Retry borné unique avec backoff + jitter sur `504`/timeout, puis diagnostic explicite. |
| **`PROXY_ERROR`** | HTTP `502` / `504` / JSON invalide | Indique la panne passerelle `/api/gdelt` sans fabriquer de données. |
| **`CORS`** | `TypeError` / `Failed to fetch` sur appel direct | Signale l'absence de proxy `/api/gdelt` et le blocage CORS navigateur. |
| **`NOT_FOUND`** | HTTP `404` ou HTML SPA retourné par `/api/gdelt` | Tente un appel direct GDELT en diagnosticant l'absence de proxy. |
| **`SERVER_ERROR`** | HTTP `5xx` (autre) | Affiche le code HTTP exact retourné par l'amont. |
| **`EMPTY`** | `articles: []` ou `{}` avec `200 OK` | Affiche l'état vide explicite (sans bascule démo) avec le bouton « Élargir ». |
