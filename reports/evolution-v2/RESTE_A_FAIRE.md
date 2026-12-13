# Reste à Faire & Limites Connues — NewsScope Wire (V2)

**Date :** 13 décembre 2026

Ce document recense de manière transparente les vérifications et améliorations qui restent à exécuter hors de cet environnement conteneurisé ou lors d'une phase ultérieure :

---

## 1. Vérifications Environnementales Non Exécutables Localement

1. **Validation réseau GDELT `200 OK` depuis une IP non limitée :**
   - Lors de la sonde `node scripts/feasibility-check.mjs` exécutée le 13/12/2026 à `20:42 UTC`, GDELT a renvoyé `HTTP 429 Too Many Requests` sur les 3 domaines (`afp.com`, `reuters.com`, `bloomberg.com`) en raison de la limitation par IP mutualisée du conteneur.
   - **Action requise :** Déployer sur Cloudflare Pages (`npx wrangler pages deploy dist`) ou exécuter `npx wrangler pages dev dist` depuis un poste/Edge non throttlé afin de confirmer en conditions réelles le parsing `200 OK` et le `X-Cache-Status: HIT`.
2. **Exécution de la suite Playwright End-to-End dans Chromium réel :**
   - Le scénario E2E `tests/e2e/newsscope.spec.ts` et `playwright.config.ts` sont écrits et configurés (`npm run test:e2e`), mais le conteneur ne dispose pas du binaire Chromium.
   - **Action requise :** Exécuter `npx playwright install chromium && npm run test:e2e` en local ou sur CI GitHub Actions pour valider en navigateur réel l'enregistrement Service Worker, le mode offline réel, et l'installation PWA.
3. **Test de prévisualisation Cloudflare `wrangler pages dev` :**
   - La fonction `functions/api/gdelt.ts` est vérifiée par tests unitaires simulés (`tests/gdeltIntegration.test.ts`), mais n'a pas encore été exécutée dans le runtime `workerd` de `wrangler pages dev`.

---

## 2. Optimisations Techniques Secondaires (Non Bloquantes)

1. **Découpage de bundle (`code-splitting`) :**
   - `npm run build` émet un avertissement Vite sur la taille du chunk JS principal (`dist/assets/index-CvH3Fb7S.js` = `686.76 kB` > `500 kB`, `184.44 kB` gzip).
   - **Piste :** Charger paresseusement (`React.lazy`) `FiltresView`, `FavorisView`, `DetailView`, `AProposView`, `JsonInspectorModal` et `NetworkDiagnosticDrawer`.
2. **Nettoyage des dépendances héritées du gabarit :**
   - `package.json` conserve `@google/genai`, `lucide-react`, `motion` et `dotenv` qui ne sont pas importés par les modules V2. Par ailleurs, `npm audit --omit=dev` signale 1 vulnérabilité transitive (`ws@8.22.0`) portée uniquement par `@google/genai`.
   - **Piste :** Retirer `@google/genai` (et autres paquets inutilisés) puis régénérer `package-lock.json` si l'application n'utilise aucune fonctionnalité Gemini.
3. **Pipeline CI GitHub Actions (`.github/workflows/ci.yml`) :**
   - Ajouter un job optionnel Playwright (`playwright install --with-deps chromium && npm run test:e2e`) afin d'exécuter automatiquement les tests E2E sur chaque pull request.
