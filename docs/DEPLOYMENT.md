# Déploiement

NewsScope se déploie sur **Cloudflare Workers** (fichiers statiques + les routes `/api/news` et `/api/feed`).
Aucune variable d'environnement, aucun secret, aucune clé d'API.

## Configuration (`wrangler.toml`)

- `main = "worker/index.ts"` : le Worker.
- `[assets]` : sert `dist/`, avec repli sur `index.html` pour les routes de l'application.
- `run_worker_first = ["/api/*"]` : les routes `/api/*` passent par le Worker.
- `name` doit correspondre au nom du Worker dans le tableau de bord Cloudflare (`newsscope`).

## Option 1 — Workers Builds (dépôt GitHub connecté)

1. Dans Cloudflare : **Workers & Pages → Créer → Importer un dépôt**, choisir le dépôt.
2. Commande de build : `npm run build`. Commande de déploiement : `npx wrangler deploy`.
3. Chaque push sur `main` déploie la production ; chaque pull request obtient une version de prévisualisation.

## Option 2 — en ligne de commande

```bash
npx wrangler login
```

```bash
npm run deploy
```

## Cloudflare Pages

Un projet **Pages** connecté au même dépôt fonctionne aussi (build `npm run build`, dossier `dist`) :
`functions/api/[[path]].ts` y sert `/api/*` avec le code du Worker. Un seul des deux déploiements suffit ; gardez
celui dont vous utilisez l'adresse (`*.pages.dev` ou `*.workers.dev`) pour éviter d'avoir deux sites à surveiller.

## Vérifier

- `https://<votre-worker>.workers.dev/api/news` doit renvoyer un JSON `{ fetchedAt, items, sources }`.
- `sources` indique, pour chaque flux, `ok`, le nombre d'articles et l'erreur éventuelle.

## Réponses de `/api/news`

| Code | Cas |
| --- | --- |
| `200` | Au moins une source a répondu. Mise en cache 10 min à l'Edge (`s-maxage=600`). |
| `502` | Aucune source n'a répondu (non mis en cache). |
| `405` | Méthode autre que `GET`. |
| `404` | Autre route `/api/*`. |

## Réponses de `/api/feed?url=…`

| Code | Cas |
| --- | --- |
| `200` | Flux lu : `{ fetchedAt, url, title, site, lang, items }`. Mis en cache 10 min à l'Edge. |
| `400` | Paramètre `url` absent, invalide ou non autorisé (réseau local, port exotique…). |
| `502` | Site injoignable, flux vide, illisible ou trop volumineux, aucun flux trouvé sur la page : `{ error }`. Non mis en cache. |
| `405` | Méthode autre que `GET`. |

## Dépannage

| Symptôme | Cause probable | Action |
| --- | --- | --- |
| « Aucune source n'a répondu » | Problème réseau du Worker ou de tous les sites | L'application réessaie seule ; l'erreur de chaque source est dans **Détails techniques**. |
| Une source « indisponible (HTTP 403) » | Le site refuse les requêtes du Worker | La masquer dans **Sources** ou changer son URL dans `shared/feeds.ts`. |
| Une source « flux vide ou illisible » | URL du flux changée | Mettre à jour l'URL dans `shared/feeds.ts`. |
| « Le service d'actualités est introuvable à cette adresse » (avant la V4.3 : « Réponse inattendue du serveur (HTTP 200) ») | Site servi sans sa partie serveur : hébergement statique seul, ou Cloudflare Pages sans le dossier `functions/` | Déployer avec `wrangler deploy`, ou redéployer Pages avec la V4.3. Réessayer ne sert à rien. |
| « Missing entry-point to Worker script » | Ancienne configuration | Vérifier `main` dans `wrangler.toml`. |
| Ajout d'un flux : « service /api/feed introuvable » | Worker antérieur à la V4.2 encore déployé | Redéployer. |
| Ajout d'un flux : « aucun flux RSS ou Atom trouvé » | Adresse d'une page qui n'annonce pas de flux | Chercher le lien RSS sur le site (souvent `/feed`, `/rss`, `/rss.xml`). |

## Ajouter ou retirer une source

Pour tous les visiteurs : modifier la liste `FEEDS` dans `shared/feeds.ts` (`id`, `name`, `url`, `lang`, `site`),
puis redéployer. Pour soi seul : onglet **Sources → Mes flux**, sans redéploiement.
