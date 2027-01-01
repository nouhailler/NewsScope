# NewsScope — lecteur d'actualités (flux RSS)

NewsScope est une application web installable (PWA) qui réunit les titres de plusieurs rédactions
françaises et internationales à partir de leurs **flux RSS publics**. Pas de compte, pas de clé d'API,
pas de traçage : les articles s'ouvrent sur le site de la rédaction.

## Fonctionnement

```
Navigateur ──► /api/news (Worker Cloudflare) ──► flux RSS des rédactions (en parallèle)
     │                       │
     ├──► /api/feed?url=… ───┼──► vos flux personnels (un appel par flux)
     ▲                       │
     └──── JSON trié ◄────────┘   cache 10 min à l'Edge
```

- Le Worker (`worker/index.ts`) lit les 10 flux définis dans `shared/feeds.ts`, les analyse
  (RSS 2.0, RSS 1.0/RDF, Atom), retire les paramètres de suivi des liens et renvoie une liste triée par date.
- Une source en panne n'empêche pas les autres : elle est signalée « indisponible » dans l'application.
- Si aucun article n'arrive, l'application explique la cause et réessaie seule quand la panne est passagère
  (30 s, 1, 2, 5 puis 10 min).
- La réponse est mise en cache 10 minutes : les sites ne sont pas sollicités à chaque visite.
- Vos **flux personnels** (lien RSS/Atom ou fichier OPML, onglet Sources) sont lus par `/api/feed`
  et mélangés aux autres articles. Leur liste reste sur votre appareil.

## Écrans

| Onglet | Contenu |
| --- | --- |
| **Flux** | Articles récents, recherche, période (Tout / 6 h / 24 h), filtre par source, actualisation manuelle ou automatique (10 min). |
| **Favoris** | Favoris, archives et cache des dernières 24 h ; vider le cache ou tout effacer. |
| **Sources** | Choix de la langue (toutes, français, anglais) et des rédactions affichées ; état de chaque flux. Section **Mes flux** : ajouter un lien RSS, importer ou exporter un fichier OPML, retirer un flux. |
| **À propos** | Principes et fonctionnement. |

Le bouton nuage de l'en-tête active le **mode hors connexion** : seuls les archives et le cache local sont affichés.

## Sources

Par défaut : Le Monde, franceinfo, France 24, RFI, Le Figaro, BBC News, The Guardian, Al Jazeera, DW, New York Times.
Vous pouvez en ajouter jusqu'à 50 dans **Sources → Mes flux**.
Reuters, Bloomberg et l'AFP ne publient pas de flux public gratuit. Voir [`docs/SOURCES.md`](./docs/SOURCES.md).

## Développement

```bash
npm install
```

```bash
npm run dev
```

Le serveur Vite fournit aussi `/api/news` (cache mémoire 10 min) et `/api/feed` (sans cache). Autres commandes :

| Commande | Rôle |
| --- | --- |
| `npm run lint` | Vérification TypeScript |
| `npm test` | Tests (node:test) |
| `npm run build` | Build de production dans `dist/` |
| `npm run preview` | Build puis Worker local (`wrangler dev`) |
| `npm run deploy` | Build puis déploiement Cloudflare (`wrangler deploy`) |

## Déploiement

Cloudflare Workers avec fichiers statiques. Aucune variable ni secret n'est nécessaire.
Voir [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md).

## Documentation

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — organisation du code et des données
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) — déploiement et dépannage
- [`docs/SOURCES.md`](./docs/SOURCES.md) — sources et usage des flux
- [`docs/PRIVACY.md`](./docs/PRIVACY.md) — données et confidentialité
- [`CHANGELOG.md`](./CHANGELOG.md)

Licence Apache-2.0.
