# Architecture Système — NewsScope Wire (V3)

## 1. Vue d'Ensemble

NewsScope Wire est un téléscripteur d'information internationale et financière reposant sur un front-end React/TypeScript/PWA, une persistance souveraine IndexedDB (`NewsScope_v1` v2) et un proxy `/api/gdelt` double cible (Cloudflare Pages Function en Edge ou Express en Node.js) partageant un module de validation commun (`shared/gdeltProxy.ts`).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          NAVIGATEUR UTILISATEUR                        │
│                                                                        │
│   ┌─────────────────────┐               ┌──────────────────────────┐   │
│   │  Vues React V2      │ ◄───────────► │ Contrôleur (src/App.tsx) │   │
│   │  FluxDirectView     │               │ • AbortController stale  │   │
│   │  FiltresView        │               │ • Modes live/demo/offline│   │
│   │  DetailView         │               │ • Isolation favoris/cache│   │
│   │  FavorisView        │               └────────────┬─────────────┘   │
│   │  NetworkDiagnostic  │                            │                 │
│   └──────────┬──────────┘                            ▼                 │
│              │                          ┌──────────────────────────┐   │
│              ▼                          │ Client GDELT             │   │
│   ┌─────────────────────┐               │ (src/services/           │   │
│   │ IndexedDB v2        │               │  gdeltService.ts)        │   │
│   │ (NewsScope_v1)      │               │ • Cooldown 5s & Retry    │   │
│   │ • dispatches (24h)  │               │ • Timeout 12s            │   │
│   │ • archives (pérenne)│               │ • Garde SPA HTML         │   │
│   │ • favorites (réels) │               └────────────┬─────────────┘   │
│   │ • demo_favorites    │                            │                 │
│   │ • presets           │                            │                 │
│   └─────────────────────┘                            │                 │
└──────────────────────────────────────────────────────┼─────────────────┘
                                                       │
                         GET /api/gdelt
                         ├── Cloudflare Workers : worker/index.ts → même gestionnaire
                         ├── Cloudflare Pages : functions/api/gdelt.ts (_routes.json)
                         │     └── option relais : → server.ts à IP propre (shared/gdeltRelay.ts)
                         ├── Node/Express     : server.ts
                         ├── Dev local        : vite.config.ts (proxy Vite)
                         └── Repli si 404     : https://api.gdeltproject.org (CORS limité)
                                                       │
                                                       ▼
                                          ┌────────────────────────┐
                                          │   GDELT Global Online  │
                                          │     News Graph 2.0     │
                                          │  (api.gdeltproject.org)│
                                          └────────────────────────┘
```

---

## 2. Couche Proxy & Validation Partagée

1. **Module partagé (`shared/gdeltProxy.ts`) :**
   - Valide les paramètres autorisés (`query`, `mode=artlist`, `format=json`, `sort`, `maxrecords` borné entre `1` et `100`, `timespan` ou couple `startdatetime`/`enddatetime`).
   - Rejette toute requête sans `query` ou dépassant 1 000 caractères (`HTTP 400`).
   - Produit une clé de cache canonique (`cacheKey`) et les en-têtes CORS standard (`PROXY_CORS_HEADERS`).
2. **Cloudflare Pages Function (`functions/api/gdelt.ts`) :**
   - Gère `OPTIONS` (`204`) et `GET` avec `caches.default` (TTL 60 s), timeout amont de 20 s, appel amont partagé `shared/gdeltUpstream.ts` (réparation JSON, erreurs texte GDELT → `400`, `{}` → 0 article) avant mise en cache et propagation fidèle de `429` + `Retry-After`.
   - Mode relais optionnel (`GDELT_RELAY_URL` + `GDELT_RELAY_TOKEN`) : transmet la requête validée à un `server.ts` ayant sa propre IP, protégé par l'en-tête `X-NewsScope-Relay-Token` (`shared/gdeltRelay.ts`), pour éviter les `429` GDELT dus aux IP partagées de Cloudflare.
   - Routée exclusivement via `public/_routes.json` (`include: ["/api/*"]`) afin d'éviter le fallback HTML SPA sur les routes API.
3. **Serveur Express (`server.ts`) :**
   - Implémente la même logique pour les déploiements Node/Docker/VPS via `shared/gdeltProxyCore.ts` (également utilisé par le serveur de dev Vite) : cache mémoire 60 s, file d'attente amont 1 req / 5 s, fusion des requêtes identiques, timeout 20 s et réponse `404` JSON sur toute route `/api/*` inconnue.

---

## 3. Connecteur Client & Normalisation

- **`src/services/gdeltService.ts` :**
  - Construit les requêtes GDELT via `src/services/gdeltQuery.ts` : périmètre de sources (`sourceScope` : `agencies` / `press` / `all`, opérateur `domain:`), mots-clés assainis (`sanitizeKeywordQuery`), thèmes fusionnés en un seul groupe OR (`TOPIC_TERMS`), `sourcelang:french|english`, tri `DateDesc|HybridRel`, fenêtre `timespan` ou bornes UTC `startdatetime`/`enddatetime`.
  - Applique un timeout client de 40 s (supérieur au timeout proxy de 20 s + attente en file), une option `waitForCooldown` (attente du créneau GDELT au lieu d'une erreur, la nouvelle requête remplaçant l'ancienne), un verrou `isRequestInProgress`, un garde `latestRequestSeq` + `AbortSignal`, un cooldown minimal de 5 s et un retry borné avec backoff + jitter sur `502`/`503`/`504`/timeout.
- **`src/services/gdeltNormalizer.ts` :**
  - Vérifie le nom d'hôte réel (`extractHostname`, `isLegitimateAgencyDomain`) pour prévenir tout spoofing (`reuters.com.example.org`).
  - Classe les domaines non canoniques en `other` sans attribution fautive à l'AFP.
  - Nettoie les traceurs marketing (`sanitizeUrl`) pour générer `cleanedUrl` et calcule le hash SHA-256 FIPS 180-4 sur octets UTF-8.

---

## 4. Stockage Souverain IndexedDB (`NewsScope_v1`, Version 2)

| Object Store | Rôle | Cycle de vie / Garde-fous |
| :--- | :--- | :--- |
| **`dispatches`** | Cache temporaire des dépêches GDELT consultées | Éviction automatique TTL 24 h et borne LRU à 250 entrées. Rejette strictement `isMock: true`. |
| **`archives`** | Sauvegarde durable manuelle ou liée aux favoris réels | Conservation pérenne hors-ligne sans expiration TTL. Rejette strictement `isMock: true`. |
| **`favorites`** | Identifiants favoris réels + horodatage | Strictement isolés du mode démo ; migration automatique depuis `localStorage` et IDB v1. |
| **`demo_favorites`** | Identifiants épinglés en mode Démonstration | Strictement cloisonnés ; jamais chargés en mode `live` ou `offline`. |
| **`presets`** | Préréglages de filtres utilisateur | Persistés localement dans IndexedDB. |

---

## 5. PWA & Service Worker (`public/sw.js`)

- Version de cache statique : `newsscope-static-v2.0.0`.
- **Requêtes `/api/*` :** Stratégie *Network-Only* avec réponse JSON `503` structurée en cas de coupure réseau (jamais de cache caché ni de HTML SPA).
- **Navigations (`navigate`) :** *Network-First* avec repli vers `/index.html` en cache pour permettre le démarrage hors-ligne.
- **Assets statiques (`/assets/*`, icônes, manifeste) :** *Cache-First* avec mise en cache dynamique après succès `200` et réponse `503` textuelle explicite hors-ligne si l'asset n'a pas encore été visité.
