# Architecture

## Vue d'ensemble

| Partie | Fichiers | Rôle |
| --- | --- | --- |
| Agrégation RSS | `shared/feeds.ts` | Liste des sources, téléchargement parallèle (délai 8 s par flux), analyse RSS 2.0 / RSS 1.0 / Atom, nettoyage des liens, tri par date. Lecture d'un flux quelconque (`fetchSingleFeed`) : contrôle d'adresse, découverte du flux d'une page HTML, titre et langue. |
| OPML | `shared/opml.ts` | Lecture (`parseOpml`) et écriture (`buildOpml`) de listes de flux. |
| Worker | `worker/index.ts` | `GET /api/news` et `GET /api/feed?url=…`, cache Edge 10 min ; sert les fichiers de `dist/`. |
| Fonction Pages | `functions/api/[[path]].ts` | Sert `/api/*` avec le code du Worker sur un déploiement Cloudflare Pages ; ignorée par Workers. |
| Serveur de dév. | `vite.config.ts` | `/api/news` (cache mémoire 10 min) et `/api/feed` en développement. |
| Client | `src/services/newsService.ts` | `/api/news` et un appel `/api/feed` par flux personnel (6 en parallèle, délai 20 s), fusion et tri ; messages d'erreur en français. |
| Erreurs | `src/services/newsError.ts`, `src/components/FeedErrorInfo.tsx` | Type d'erreur, explication, délais des essais automatiques, affichage. |
| Flux personnels | `src/utils/customFeeds.ts` | Liste mémorisée, dédoublonnage, import OPML, limite de 50. |
| Application | `src/App.tsx`, `src/components/*` | Écrans Flux, Favoris, Sources, À propos, Détail. |
| Stockage local | `src/utils/indexedDB.ts`, `src/utils/storage.ts`, `src/utils/filterDefaults.ts` | IndexedDB et `localStorage`. |
| Hors connexion | `public/sw.js` | Met en cache l'interface ; `/api/*` n'est jamais mis en cache par le service worker. |

## Format d'un article

```ts
{ id, title, summary, url, sourceId, sourceName, site, lang: 'fr' | 'en', publishedAt: string | null, image? }
```

`id` est une empreinte (FNV-1a) de l'URL nettoyée. 30 articles au plus par flux, doublons d'URL retirés.

## Données locales

Base IndexedDB `NewsScope` (version 1). L'ancienne base `NewsScope_v1` est supprimée à l'ouverture.

| Store | Contenu | Durée |
| --- | --- | --- |
| `dispatches` | Cache des articles reçus | 24 h, 300 entrées au plus |
| `archives` | Articles archivés (et favoris) | Jusqu'à suppression |
| `favorites` | Identifiants des favoris | Jusqu'à suppression |

`localStorage` : `newsscope_filters_v4` (sources masquées, langue), `newsscope_custom_feeds_v1`
(flux personnels : `id`, `name`, `url`, `lang`, `site`), `newsscope_offline_mode`,
`newsscope_auto_refresh`, `newsscope_theme`.

## Flux personnels

- Identifiant `c-<empreinte de l'URL>` ; les articles reçoivent `c-…-<empreinte du lien>`, le nom, le site et la
  langue choisis par l'utilisateur.
- `GET /api/feed?url=…` renvoie `{ fetchedAt, url, title, site, lang, items }` (`200`, mis en cache 10 min),
  `{ error }` avec `400` (adresse refusée) ou `502` (flux injoignable ou illisible, non mis en cache).
- Si `/api/news` échoue mais qu'un flux personnel répond, ses articles sont affichés et les sources par défaut
  sont signalées indisponibles.

## Actualisation

- Au démarrage, au retour de la connexion, sur le bouton « Actualiser », et après chaque ajout, retrait ou
  changement de langue d'un flux personnel.
- Toutes les 10 minutes si « Auto » est activé.
- Une requête en cours est annulée si une nouvelle commence.
- Après un échec, selon le type d'erreur :

| Type | Cas | Nouvel essai automatique |
| --- | --- | --- |
| `network` | Serveur injoignable depuis l'appareil | Oui |
| `timeout` | Pas de réponse en 20 s | Oui |
| `server` | Réponse en erreur (autre que 404) sans liste d'articles | Oui |
| `sources` | `502` : aucune rédaction n'a répondu au serveur | Oui |
| `missing` | `404`, ou réponse `200` qui n'est pas la liste d'articles (page HTML) | Non : le déploiement est à corriger |

Délais : 30 s, 1, 2, 5 puis 10 min, onglet visible uniquement ; et immédiatement quand le réseau revient.
