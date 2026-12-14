# NewsScope Wire — Terminal de Dépêches Internationales & Géopolitiques (V3)

> **Nouveautés V3** (voir [`CHANGELOG.md`](./CHANGELOG.md)) : requêtes GDELT désormais valides, périmètre de sources « Agences + presse » par défaut (les sites d'agences seuls renvoyaient presque toujours un flux vide), bouton « Élargir », auto-actualisation 5 min, filtres mémorisés, file d'attente proxy au lieu d'erreurs 429.

NewsScope Wire est un téléscripteur d'actualité financière et géopolitique conçu pour les journalistes, analystes macro-économiques et professionnels de l'information. L'application agrège et normalise les flux d'agences de presse mondiales (Reuters, Bloomberg, AFP) via l'API publique **GDELT Global Online News Graph (DOC 2.0)**, avec proxy compatible **Cloudflare Pages Functions** et **Node/Express**, stockage souverain **IndexedDB (`NewsScope_v1` v2)** et résilience **Progressive Web App (PWA)**.

---

## ⚡ Caractéristiques Principales (V2)

- **Connecteur Réel GDELT DOC 2.0 (`src/services/gdeltService.ts`) :**
  - Verrou anti-concurrence (`isRequestInProgress`), garde contre les réponses obsolètes (`latestRequestSeq` + `AbortController` externe) et timeout client 12 s.
  - Temporisation minimale (cooldown 5 s, attendu automatiquement plutôt que signalé en erreur) et respect strict de l'en-tête HTTP `Retry-After` en cas de `429 Too Many Requests`.
  - Requêtes construites selon la syntaxe GDELT (`src/services/gdeltQuery.ts`) : ET implicite, `OR` entre parenthèses non imbriquées, `-mot` pour exclure, termes ≥ 3 caractères.
  - Retry borné avec backoff exponentiel + jitter uniquement sur erreurs transitoires (`502` / `503` / `504` / timeout).
  - Détection du fallback HTML SPA sur `/api/gdelt` et diagnostic transparent des erreurs CORS / réseau / proxy / JSON invalide.
- **Double Architecture Proxy (Cloudflare Pages + Node/Express) :**
  - **Edge Cloudflare Pages (`functions/api/gdelt.ts`) :** Validation stricte des paramètres via `shared/gdeltProxy.ts`, cache Edge (`caches.default`, 60 s), timeout 20 s, relais des erreurs texte GDELT en `400`, forwarding `429` + `Retry-After`, routage via `public/_routes.json` et `wrangler.toml`.
  - **Serveur Node/Express (`server.ts`) :** Proxy `/api/gdelt` avec cache mémoire (60 s), anti-rafale serveur (5 s), distribution statique `dist/` et réponse `404` JSON sur toute route `/api/*` inconnue.
- **Séparation Stricte des Modes & Provenances :**
  - **Flux Direct (`live`) :** Affiche uniquement les dépêches reçues de GDELT (aucun repli silencieux vers la démo dans la liste ou la vue détail ; conservation des dépêches déjà chargées en cas d'erreur réseau/429 ultérieure).
  - **Mode Démonstration (`demo`) :** Jeu fictif (`isMock: true`, `provenance: 'demo'`) clairement signalé par un bandeau permanent, avec favoris isolés dans `demo_favorites`.
  - **Mode Hors-Ligne (`offline`) :** Affiche uniquement les archives et le cache réel stockés dans IndexedDB (rejet strict de toute entrée `isMock: true` dans les stores réels).
- **Stockage Souverain IndexedDB (`NewsScope_v1`, version 2) :**
  - Stores distincts : `dispatches` (cache temporaire TTL 24 h / borne LRU 250 entrées), `archives` (conservation pérenne), `favorites` (favoris réels), `demo_favorites` (isolé), `presets` (préréglages de filtres persistants).
  - Migration automatique non destructive v1 → v2 avec nettoyage des éventuelles données de démo héritées.
- **Filtres Réels & Préréglages (`FiltresView.tsx` & `FluxDirectView.tsx`) :**
  - Agences (`Reuters`, `Bloomberg`, `AFP`), mots-clés booléens, sujets thématiques (`TOPIC_QUERY_MAP`), langue (`FR` / `EN` / `ALL`), fenêtre temporelle (`24h` / `7j` / `30j` / `manual` avec dates UTC), tri (`recent` / `relevance`), limite par lot et filtrage client `excludeThirdParty`.
  - Édition locale sans rafale réseau jusqu'à validation explicite (`Appliquer les filtres`).
- **Interface (refonte « lecture d'abord ») :**
  - Thème **clair « papier »** et **sombre**, suivant le système par défaut ; bouton soleil/lune dans l'en-tête (cycle Système → Clair → Sombre, mémorisé dans `localStorage` `newsscope_theme`). Couleurs centralisées en jetons CSS (`src/index.css`).
  - Flux : barre d'état compacte (détails techniques dans « ⋯ »), article « À la une », cartes avec image, regroupement par jour (Aujourd'hui, Hier…), grille 2–3 colonnes sur grand écran, puces de sources générées à partir des articles reçus.
  - Détail : titre, date locale et image en premier, bouton « Lire l'article sur … » ; provenance, SHA-256 et données brutes regroupées plus bas (télémétrie repliable).
  - Filtres en cartes avec barre « Appliquer » collante (modifications non appliquées signalées) ; À propos condensé (principes, fonctionnement, état de l'application).
  - Navigation : barre basse sur mobile, onglets dans l'en-tête sur grand écran ; pastille d'état (Direct / Démo / Hors-ligne / Erreur) ouvrant le diagnostic réseau.
- **Transparence & Intégrité Cryptographique :**
  - Décapage déterministe des traceurs d'URL (`utm_*`, `fbclid`, `gclid`, `cmpid`, `taid`, etc.) et ouverture sortante via `cleanedUrl`.
  - Hachage SHA-256 FIPS 180-4 vérifiable en direct dans `DetailView` et `JsonInspectorModal`.
  - Sonde réseau et diagnostics système réels dans `NetworkDiagnosticDrawer` et `AProposView` (zéro donnée télémétrique fabriquée).

---

## 🚀 Démarrage Rapide

```bash
# Installation reproductible (avec package-lock.json)
npm ci

# Développement local (proxy Vite /api/gdelt)
npm run dev

# Build de production statique (génère dist/)
npm run build

# Serveur Node.js full-stack (dist/ + /api/gdelt)
npm start

# Cloudflare Workers (worker/index.ts sert dist/ + /api/gdelt)
npx wrangler dev        # test local
npx wrangler deploy     # production

# Ou Cloudflare Pages avec Edge Function
npx wrangler pages dev dist
```

> **GDELT renvoie des 429 sur Cloudflare ?** Les IP de Cloudflare sont partagées. Le mode relais fait passer `/api/gdelt` par un petit serveur NewsScope à IP propre (`Dockerfile` fourni) : voir [`docs/DEPLOYMENT.md` §3 bis](./docs/DEPLOYMENT.md).

L'application est disponible sur `http://localhost:3000` en développement/Express, ou `http://localhost:8788` via `wrangler pages dev`.

---

## 🩺 Dépannage : « le flux est vide »

| Symptôme | Cause probable | Action |
| :--- | :--- | :--- |
| « Aucune dépêche trouvée » avec le périmètre « Agences seules » | GDELT indexe peu reuters.com / bloomberg.com / afp.com | Bouton **Élargir à la presse internationale** |
| « Requête refusée par GDELT : … » | Mot-clé trop court (< 3 lettres) ou syntaxe non supportée | Simplifier : `mot`, `"expression exacte"`, `(a OR b)`, `-exclu` |
| « Dépêches masquées par le filtre strict d'agences » | Option « Exclure strictement les rediffusions » active | Bouton **Afficher toutes les sources reçues** |
| Erreur `502` / `504` sur `/api/gdelt` | GDELT lent ou indisponible | Réessayer plus tard ; les dépêches déjà chargées sont conservées |
| Pas de `/api/gdelt` (site statique sans Functions) | Proxy absent : l'appel direct est bloqué par CORS | Déployer avec `functions/` (Cloudflare Pages) ou `npm start` |

---

## 🧪 Tests & Qualité

```bash
# Suite complète : 63 tests automatisés sur 9 suites (unitaires, IDB, proxy Express/CF, React UI)
npm test

# Validation stricte des types TypeScript
npm run lint

# Compilation de production Vite
npm run build

# Tests E2E Playwright (nécessite un binaire Chromium installé localement)
npm run test:e2e
```

---

## 📚 Documentation & Rapports

- [Provenance & Cycle de Vie des Données (`docs/DATA_PROVENANCE.md`)](./docs/DATA_PROVENANCE.md)
- [Statut d'Implémentation V2 (`docs/IMPLEMENTATION_STATUS.md`)](./docs/IMPLEMENTATION_STATUS.md)
- [Architecture Système (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [Guide de Déploiement Cloudflare Pages & Node (`docs/DEPLOYMENT.md`)](./docs/DEPLOYMENT.md)
- [Guide de Validation & Tests (`docs/TESTING.md`)](./docs/TESTING.md)
- [Rapport de Faisabilité Technique GDELT (`docs/FEASIBILITY_REPORT.md`)](./docs/FEASIBILITY_REPORT.md)
- [Sources d'Information & Cadre Légal (`docs/SOURCES.md`)](./docs/SOURCES.md)
- [Charte de Confidentialité (`docs/PRIVACY.md`)](./docs/PRIVACY.md)
- [Rapports d'Évolution V2 (`reports/evolution-v2/RAPPORT_EVOLUTION.md`)](./reports/evolution-v2/RAPPORT_EVOLUTION.md)

---

## 📄 Licence

Apache-2.0
