# Architecture

## Vue d'ensemble

| Partie | Fichiers | Rôle |
| --- | --- | --- |
| Agrégation RSS | `shared/feeds.ts` | Liste des sources, téléchargement parallèle (délai 8 s par flux), analyse RSS 2.0 / RSS 1.0 / Atom, nettoyage des liens, tri par date. |
| Worker | `worker/index.ts` | `GET /api/news` avec cache Edge 10 min ; sert les fichiers de `dist/`. |
| Serveur de dév. | `vite.config.ts` | `/api/news` en développement (cache mémoire 10 min). |
| Client | `src/services/newsService.ts` | Appel de `/api/news` (délai 20 s), messages d'erreur en français. |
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

`localStorage` : `newsscope_filters_v4` (sources masquées, langue), `newsscope_offline_mode`,
`newsscope_auto_refresh`, `newsscope_theme`.

## Actualisation

- Au démarrage, au retour de la connexion, sur le bouton « Actualiser ».
- Toutes les 10 minutes si « Auto » est activé.
- Une requête en cours est annulée si une nouvelle commence.
