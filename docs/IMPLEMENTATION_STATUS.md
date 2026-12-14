# Statut d'Implémentation & Matrice de Conformité — NewsScope Wire (V2)

**Date de révision :** 13 décembre 2026  
**Version applicative :** `2.0.0`  
**Statut global :** Évolution V2 achevée et vérifiée par build + tests automatisés (`63/63` passés sur `9` suites, `tsc --noEmit` à 0 erreur, `vite build` réussi). Tests navigateur Chromium (`playwright`) et validation réseau 200 OK sur IP Cloudflare non throttled à exécuter en environnement cible.

---

## 1. Matrice des Fonctionnalités V2

| Composant / Fonctionnalité | Statut | Fichier(s) Source | Preuve / Validation |
| :--- | :--- | :--- | :--- |
| **Proxy Edge Cloudflare Pages** | `FONCTIONNEL ET VÉRIFIÉ` (logique) / déploiement à valider sur Cloudflare | `functions/api/gdelt.ts`, `shared/gdeltProxy.ts`, `public/_routes.json` | Handler `onRequestOptions` + `onRequestGet` testé avec `caches.default`, `429`, `502` et validation stricte dans `tests/gdeltIntegration.test.ts`. |
| **Cloudflare Workers** | `FONCTIONNEL ET VÉRIFIÉ` en local (`wrangler dev`, `wrangler deploy --dry-run`) / déploiement à valider sur Cloudflare | `worker/index.ts`, `wrangler.toml`, `public/.assetsignore` | Routage statique / SPA / `/api/*` testé dans `tests/worker.test.ts`. |
| **Serveur & Proxy Express Node.js** | `FONCTIONNEL ET VÉRIFIÉ` | `server.ts`, `shared/gdeltProxy.ts` | Validation `400`, cache mémoire `MISS`/`HIT`, anti-rafale 5s, forwarding `429`, `404` JSON sur `/api/*` inconnue testés sur port dynamique dans `tests/gdeltIntegration.test.ts`. |
| **Connecteur Client GDELT DOC 2.0** | `FONCTIONNEL ET VÉRIFIÉ` (avec simulation réseau) | `src/services/gdeltService.ts` | Cooldown 5s, respect `Retry-After`, retry borné `502`/`503`/`504`/timeout, `AbortController`, garde `latestRequestSeq`, détection HTML SPA. Couvert par `gdeltService.test.ts` + `gdeltIntegration.test.ts`. |
| **Normalisation, Anti-Spoofing & SHA-256** | `FONCTIONNEL ET VÉRIFIÉ` | `src/services/gdeltNormalizer.ts` | Validation stricte de domaine, classement `other`, hygiène URL (`cleanedUrl`) et SHA-256 FIPS 180-4 testés (`gdeltNormalizer.test.ts`, `DetailView`). |
| **Séparation Stricte des Modes & Provenances** | `FONCTIONNEL ET VÉRIFIÉ` | `src/App.tsx`, `src/utils/indexedDB.ts`, `src/utils/storage.ts` | Stores séparés `favorites` / `demo_favorites` / `archives` / `dispatches` ; migration v1→v2 ; rejet strict `isMock` ; vérifié par `indexedDB.integration.test.ts` + `appIntegration.test.tsx`. |
| **Filtres Avancés, Tris & Préréglages** | `FONCTIONNEL ET VÉRIFIÉ` | `src/components/FiltresView.tsx`, `src/components/FluxDirectView.tsx` | Tri `recent`/`relevance`, fenêtres `24h`/`7j`/`30j`/`manual`, sujets, langue, `excludeThirdParty`, sauvegarde/chargement/suppression `presets` IDB sans rafale réseau. |
| **Vue Détail & Inspecteur JSON Brut** | `FONCTIONNEL ET VÉRIFIÉ` | `src/components/DetailView.tsx`, `src/components/JsonInspectorModal.tsx` | Vérification SHA-256 réelle, suppression réelle du cache, archivage dédié, recherche dynamique JSON, `null` pour métriques absentes (`appIntegration.test.tsx`). |
| **Diagnostics Réseau & Système** | `FONCTIONNEL ET VÉRIFIÉ` | `src/components/NetworkDiagnosticDrawer.tsx`, `src/components/AProposView.tsx` | Suppression intégrale des fausses latences/logs ; sonde réelle `/api/gdelt`, `getStorageDiagnostics()`, état réel SW & `navigator.onLine`. |
| **PWA Manifest & Service Worker** | `IMPLÉMENTÉ MAIS NON VÉRIFIÉ` (navigateur réel) | `public/sw.js`, `public/manifest.webmanifest`, `src/main.tsx` | Version `newsscope-static-v2.0.0`, network-only JSON `503` sur `/api/*`, fallback navigation/assets hors-ligne. Reste à vérifier dans un vrai navigateur Chromium. |

---

## 2. Commandes de Validation Exécutées le 13/12/2026

- `npm run lint` (`tsc --noEmit`) : **Code sortie 0** (0 erreur TypeScript).
- `npm test` : **Code sortie 0 — 63/63 tests passés sur 9 suites**.
- `npm run build` : **Code sortie 0 — bundle `dist/` généré** (`dist/assets/index-CvH3Fb7S.js` 686,76 kB, `dist/assets/index-Bv0AEACZ.css` 47,34 kB).
- `node scripts/feasibility-check.mjs` : **Code sortie 0** — 3/3 réponses `HTTP 429` depuis l'IP du conteneur (résultat réel conservé dans `reports/feasibility-latest.json`).
