# Guide de Déploiement Cloudflare Pages — NewsScope Wire (V2)

**Cible :** Cloudflare Pages + Cloudflare Pages Functions (`/api/gdelt`)  
**Date :** 13 décembre 2026

---

## 1. Architecture Cible sur Cloudflare Pages

Contrairement au serveur Express `server.ts` (destiné aux environnements Node.js), Cloudflare Pages exécute exclusivement des fichiers statiques (`dist/`) couplés à des **Pages Functions** situées dans `functions/`.

L'architecture V2 fournit les 4 artefacts requis pour un déploiement immédiat sans fallback SPA erroné sur l'API :

1. **`functions/api/gdelt.ts`** :
   - Exporte `onRequestOptions` (retourne `204` + en-têtes CORS) et `onRequestGet`.
   - S'appuie sur `shared/gdeltProxy.ts` pour valider la requête (`query` requise, longueur `<= 1000`, `maxrecords` `1..100`, `mode=artlist`, `format=json`).
   - Utilise le cache Edge Cloudflare (`caches.default`, clé canonique, TTL `60 s` via `Cache-Control: public, max-age=60, s-maxage=300`) **uniquement** lorsque l'amont GDELT renvoie `200 OK` avec du JSON valide.
   - Applique un timeout strict de `9 500 ms` (`AbortController`) produisant un JSON structuré `504`.
   - Propage `429 Too Many Requests` et son en-tête `Retry-After` sans mise en cache négative persistante (`Cache-Control: no-store`).
   - Injecte `X-Proxy-Engine: cloudflare-pages-function` et `X-Cache-Status: HIT|MISS`.
2. **`public/_routes.json`** :
   - Copié tel quel dans `dist/_routes.json` lors de `npm run build`.
   - Contient `{"version": 1, "include": ["/api/*"], "exclude": []}`, garantissant que Cloudflare route `/api/gdelt` vers `functions/api/gdelt.ts` au lieu de servir `index.html`.
3. **`wrangler.toml`** :
   - Définit `name = "newsscope-wire"`, `compatibility_date = "2026-10-01"` et `pages_build_output_dir = "dist"`.
4. **Dossier compilé `dist/`** :
   - Généré par `npm run build` (`vite build`), incluant `index.html`, `assets/*`, `sw.js`, `manifest.webmanifest` et `_routes.json`.

---

## 2. Paramètres du Projet Cloudflare Pages (Dashboard)

| Paramètre | Valeur recommandée |
| :--- | :--- |
| **Framework preset** | Vite (ou None) |
| **Build command** | `npm ci && npm run build` |
| **Build output directory** | `dist` |
| **Root directory** | `/` |
| **Node.js version (build)** | `22` (`NODE_VERSION=22`) |
| **Variables d'environnement secrètes** | Aucune requise (API GDELT DOC 2.0 publique) |

---

## 3. Procédure de Test Local et Déploiement CLI (`wrangler`)

```bash
# 1. Valider la compilation et les tests avant déploiement
npm ci
npm run lint
npm test
npm run build

# 2. Tester le bundle et la Pages Function localement avec Wrangler
npx wrangler pages dev dist

# 3. Vérifier les réponses du proxy Edge local (port 8788)
curl -i "http://127.0.0.1:8788/api/gdelt?query=domainis:reuters.com&mode=artlist&maxrecords=5&format=json"

# 4. Déployer en prévisualisation ou production
npx wrangler pages deploy dist --project-name=newsscope-wire
```

---

## 4. Points de Contrôle Post-Déploiement

1. `GET https://<votre-domaine>.pages.dev/api/gdelt?query=domainis:reuters.com&mode=artlist&maxrecords=5&format=json` doit retourner du JSON (`Content-Type: application/json`), `X-Proxy-Engine: cloudflare-pages-function`, et jamais `text/html`.
2. Une seconde requête identique dans la minute doit renvoyer `X-Cache-Status: HIT`.
3. En cas de `429` GDELT, le client affiche l'alerte `RATE_LIMIT` avec décompte sans perdre les dépêches déjà chargées.
4. En coupant le réseau navigateur, l'ouverture de l'application charge l'interface PWA via `public/sw.js` (`newsscope-static-v2.0.0`) et n'expose que les dépêches `archives` / `cache` réelles.
