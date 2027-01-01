# Changelog — NewsScope

## V4.3 — 1er janvier 2027 : des erreurs expliquées

### Ajouté
- Quand aucun article n'arrive, l'écran explique **ce qui se passe** (connexion, serveur lent ou en erreur, journaux
  muets, service absent), **si attendre sert à quelque chose**, le nombre d'essais et leur heure, et des **détails
  techniques** dépliables (réponse exacte du serveur, erreur de chaque source).
- **Essais automatiques** après une panne passagère, au bout de 30 s, 1, 2, 5 puis toutes les 10 min, avec compte à
  rebours, et dès que le réseau revient. Aucun essai automatique si le service n'existe pas à cette adresse.

### Corrigé
- **Cloudflare Pages** : `/api/news` et `/api/feed` y fonctionnent à nouveau (`functions/api/[[path]].ts`, même code
  que le Worker). Depuis la V4.0, un déploiement Pages renvoyait `index.html` à la place des articles, d'où
  « Réponse inattendue du serveur (HTTP 200) » à chaque essai.
- Une coupure réseau s'affiche « Connexion impossible » et non plus « HTTP 503 » quand le service worker est actif.

## V4.2 — 30 décembre 2026 : vos propres flux RSS et OPML

### Ajouté
- Onglet **Sources**, section **Mes flux** : ajout d'un flux par son lien RSS ou Atom (ou l'adresse d'un site qui
  annonce son flux), vérifié avant l'ajout ; **import d'un fichier OPML** et **export OPML** de toutes les sources ;
  langue automatique ou choisie, modifiable par flux ; masquer ou retirer un flux. 50 flux personnels au plus,
  mémorisés sur l'appareil.
- Route `GET /api/feed?url=…` sur le Worker (et le serveur de développement) : lit un flux quelconque, refuse les
  adresses de réseau local, cache 10 min.

### Modifié
- Une erreur réseau vers un flux s'affiche « site injoignable » au lieu de « fetch failed ».
- Si `/api/news` échoue, les articles des flux personnels restent affichés.

## V4.1 — 26 décembre 2026

### Supprimé
- Source **Les Échos** : son flux RSS répondait « HTTP 503 » aux requêtes du Worker. Il reste 10 sources.

## V4.0 — 14 décembre 2026 : flux RSS à la place de GDELT

### Modifié
- **Source des articles** : les titres viennent désormais des flux RSS publics de 11 rédactions (Le Monde,
  franceinfo, France 24, RFI, Le Figaro, Les Échos, BBC News, The Guardian, Al Jazeera, DW, New York Times),
  lus par le Worker sur `/api/news` et mis en cache 10 minutes. Plus de requête GDELT, plus d'erreurs 429.
- Une source en panne est signalée « indisponible » sans bloquer les autres.
- L'onglet **Filtres** devient **Sources** : langue et choix des rédactions, avec l'état de chaque flux.
- Flux : recherche, période (Tout / 6 h / 24 h), filtre par source, actualisation automatique toutes les 10 min.
- Nouvelle base locale `NewsScope` ; l'ancienne `NewsScope_v1` est supprimée (favoris GDELT non repris).

### Supprimé
- Proxy GDELT, mode relais, `server.ts`, `Dockerfile`, fonctions Cloudflare Pages, mode démonstration,
  diagnostic réseau, inspecteur JSON, préréglages de filtres, dépendances inutilisées.
- Aucune variable ni secret n'est plus nécessaire au déploiement.

## V3.4 — 14 décembre 2026 : déploiement Cloudflare Workers

### Ajouté
- **Point d'entrée Cloudflare Workers** (`worker/index.ts`) : `npx wrangler deploy` sert `dist/` (repli SPA)
  et `/api/gdelt` avec le même gestionnaire que la fonction Pages (validation, cache Edge, mode relais).
  Les routes `/api/*` inconnues renvoient `404` JSON.

### Modifié
- `wrangler.toml` est désormais configuré pour Workers (`main`, `[assets]`). Le déploiement Pages reste possible
  avec `npx wrangler pages deploy dist`. Corrige l'échec « Missing entry-point to Worker script » quand le dépôt
  est connecté à un projet Workers.

## V3.3 — 14 décembre 2026 : relais GDELT à IP propre

### Ajouté
- **Mode relais** pour Cloudflare Pages : avec les variables `GDELT_RELAY_URL` et `GDELT_RELAY_TOKEN`, la fonction
  `/api/gdelt` transmet la requête validée à un serveur NewsScope (`server.ts`) hébergé sur une machine à IP
  propre, au lieu d'appeler GDELT depuis les IP partagées de Cloudflare (sources fréquentes de `429`).
- `server.ts` : variable `RELAY_TOKEN` ; si elle est définie, `/api/gdelt` exige l'en-tête
  `X-NewsScope-Relay-Token` (sinon `401`).
- En-tête de diagnostic `X-Upstream: relay | direct` sur la fonction Cloudflare.
- `Dockerfile` pour lancer le serveur / relais sur un VPS. Guide : `docs/DEPLOYMENT.md` §3 bis.

## V3.2 — 14 décembre 2026 : Filtres et À propos

### Modifié
- **Filtres** réorganisés en quatre cartes (Recherche, Sources, Période et affichage, Préréglages) avec des
  contrôles segmentés et des thèmes en pastilles. Les dates UTC n'apparaissent qu'avec « Dates », la requête
  GDELT générée est repliée. Le libellé de tri obsolète « Tone / Impact (ToneDesc) » devient « Pertinence ».
- **Barre « Appliquer » collante** en bas de l'écran : indique s'il reste des modifications non appliquées,
  combien de dépêches chargées correspondent, et affiche les avertissements de requête.
- **À propos** réécrit : présentation en une phrase, quatre principes (aucun traçage, données locales,
  provenance, liens assainis), schéma « Comment ça marche », état de l'application avec pastilles de couleur.
  L'exemple de requête est désormais généré à partir des réglages par défaut réels (l'ancien, codé en dur,
  utilisait une syntaxe périmée) et la version affichée suit le CHANGELOG.
- Composants d'interface partagés (`src/components/ui.tsx` : contrôle segmenté, interrupteur, carte de section).

## V3.1 — 14 décembre 2026 : refonte du design

### Ajouté
- **Thème clair « papier »** en plus du thème sombre ; suit le réglage du système par défaut, bouton dans l'en-tête
  (Système → Clair → Sombre), sans flash au chargement. Toutes les couleurs passent par des jetons CSS.
- **Article « À la une »**, cartes avec image (miniature à droite sur mobile), regroupement par jour,
  grille 2–3 colonnes sur tablette/ordinateur, squelettes de chargement.
- **Puces de sources dynamiques** (Le Monde, BBC, AFP…) construites à partir des articles réellement reçus.
- Navigation intégrée à l'en-tête sur grand écran.

### Modifié
- **En-tête allégé** : marque, pastille d'état (ouvre le diagnostic), thème, mode hors-ligne. Le bandeau défilant
  technique et les boutons redondants (actualiser, favoris, diagnostic) sont retirés.
- **Barre d'état du flux compacte** : une ligne (« En direct · N articles », heure de mise à jour, périmètre) ;
  latence, HTTP, requête GDELT et auto-actualisation déplacés dans le menu « ⋯ ».
- **Cartes épurées** : une seule date relative (date exacte au survol), badge « Nouveau » (< 1 h),
  suppression de l'extrait générique GDELT, des identifiants et du badge « GDELT DIRECT ».
- **Vue détail « article d'abord »** : bouton principal « Lire l'article sur {domaine} » ; provenance
  (Agence vérifiée / Presse / Rediffusion tierce / Démo), empreinte SHA-256 et stockage regroupés en bas,
  télémétrie et payload JSON repliés. Les titres de presse ne sont plus marqués « provenance non confirmée ».
- **Favoris** : mêmes cartes que le flux, onglets Favoris / Archives / Cache 24 h, puces de sources dynamiques.
- Zoom navigateur de nouveau autorisé (`user-scalable=no` retiré) ; focus clavier visible ; animations
  réduites si `prefers-reduced-motion`.

## V3 — 14 décembre 2026 : « le flux récupère enfin des dépêches »

### Corrigé
- **Requêtes GDELT invalides.** La V2 envoyait `… AND ("mot")`, des parenthèses imbriquées pour les thèmes
  et des mots de 2 lettres (`AI`, `Fed`). GDELT répond alors par un message texte (HTTP 200) au lieu de JSON,
  ce qui s'affichait comme « JSON invalide » / erreur proxy. Les requêtes respectent désormais la syntaxe GDELT :
  ET implicite (espace), `OR` uniquement entre parenthèses non imbriquées, exclusion par `-mot`, termes ≥ 3 caractères.
- **Filtres par défaut quasi vides.** Agences seules + langue FR + 2 thèmes : reuters.com / bloomberg.com / afp.com
  sont peu indexés par GDELT et publient surtout en anglais. Nouveau défaut : agences + presse internationale,
  toutes langues, sans thème, filtre strict d'agences désactivé, 50 articles par lot.
- **Langue des articles** : GDELT renvoie `French` ; la V2 testait `fra` et classait tout en anglais.
- **Tri « Pertinence »** : utilisait `ToneDesc` (tri par tonalité) → `HybridRel`.
- **Erreurs de syntaxe GDELT** : relayées avec le message GDELT (HTTP 400, catégorie `QUERY_REJECTED`)
  au lieu d'un 502 « JSON invalide ». Réponse vide `{}` traitée comme 0 article ; JSON amont malformé réparé si possible.
- **Cooldown 5 s** : un rafraîchissement trop rapproché attend son créneau (≤ 12 s) au lieu d'afficher une erreur 429 locale.
  Côté proxy Node / Vite, les requêtes sont mises en file (≤ 15 s) au lieu d'être rejetées ; requêtes identiques fusionnées.
- **Timeouts** : 20 s vers GDELT (proxy), 40 s côté client (GDELT est souvent lent).
- **`package-lock.json`** resynchronisé avec `package.json` (`npm ci` échouait, donc la CI aussi).

### Ajouté
- **Périmètre des sources** (Filtres) : « Agences + presse » (défaut), « Agences seules », « Toutes sources ».
- **Bouton « Élargir »** dans l'état vide du flux : agences → presse → toutes sources, langue « toutes », fenêtre ≥ 3 jours.
- **Bouton « Afficher toutes les sources reçues »** quand le filtre strict d'agences masque tous les articles.
- **Auto-actualisation** toutes les 5 minutes (interrupteur dans le bandeau, mémorisé, suspendue onglet masqué).
- **Filtres persistés** : les derniers filtres appliqués sont restaurés au rechargement (`localStorage`).
- **Avertissements de requête** : termes ignorés ou repli de périmètre affichés dans Filtres et dans le flux.
- Titres de presse reconnus (Le Monde, AP, BBC…) étiquetés « Presse » au lieu de « source tierce non vérifiée ».
- Le serveur de dev Vite utilise le même cœur de proxy que la production.

### Supprimé
- Opérateurs `AND` et `near:10` de la barre d'opérateurs (non valides dans GDELT DOC 2.0 sous cette forme).
