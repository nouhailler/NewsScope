/**
 * NewsScope Wire — Serveur Node.js & Proxy de Production
 *
 * Fournit :
 * 1. La route proxy /api/gdelt vers https://api.gdeltproject.org/api/v2/doc/doc
 *    avec validation stricte des paramètres, en-têtes CORS, cache mémoire (60 s),
 *    file d'attente anti-rafale (1 requête / 5 s, sans rejet immédiat) et timeout (20 s).
 * 2. La distribution des fichiers statiques de production (dist/) et le fallback SPA.
 *
 * Mode relais : si la variable d'environnement RELAY_TOKEN est définie, /api/gdelt n'accepte que les
 * requêtes portant ce jeton dans l'en-tête X-NewsScope-Relay-Token (envoyé par la fonction Cloudflare
 * Pages configurée avec GDELT_RELAY_URL / GDELT_RELAY_TOKEN). Le serveur sert alors de relais à IP propre.
 */

import express from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PROXY_CORS_HEADERS } from './shared/gdeltProxy.js';
import { createGdeltProxyCore } from './shared/gdeltProxyCore.js';
import { RELAY_TOKEN_HEADER, relayTokenMatches } from './shared/gdeltRelay.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Cœur proxy partagé : cache mémoire 60 s, file d'attente 1 req / 5 s vers GDELT, fusion des requêtes identiques
const proxyCore = createGdeltProxyCore({ engine: 'node-express' });

export function resetServerProxyStateForTests(
  overrides?: { minIntervalMs?: number; maxWaitMs?: number }
): void {
  proxyCore.reset(overrides);
}

app.use((req, res, next) => {
  Object.entries(PROXY_CORS_HEADERS).forEach(([k, v]) => res.header(k, v));
  res.header('X-Proxy-Engine', 'node-express');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Proxy route pour l'API GDELT DOC 2.0
app.get('/api/gdelt', async (req, res) => {
  // Lu à chaque requête pour rester modifiable en test
  const relayToken = process.env.RELAY_TOKEN?.trim();
  if (relayToken && !relayTokenMatches(relayToken, req.get(RELAY_TOKEN_HEADER))) {
    return res
      .status(401)
      .set('Cache-Control', 'no-store')
      .json({ error: 'Jeton de relais manquant ou invalide' });
  }
  const result = await proxyCore.handle(req.query as Record<string, unknown>);
  Object.entries(result.headers).forEach(([k, v]) => res.setHeader(k, v));
  res.status(result.status).send(result.body);
});

// Distribution des fichiers statiques compilés
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));

// Fallback SPA (hors routes API)
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Route API introuvable' });
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

const isMainModule = Boolean(
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
);

if (process.env.NODE_ENV !== 'test' && isMainModule) {
  app.listen(PORT, () => {
    console.log(`[NewsScope Wire] Serveur de production démarré sur le port ${PORT}`);
    console.log(`[NewsScope Wire] Proxy GDELT opérationnel sur http://localhost:${PORT}/api/gdelt`);
    if (process.env.RELAY_TOKEN?.trim()) {
      console.log('[NewsScope Wire] Mode relais actif : /api/gdelt exige le jeton RELAY_TOKEN');
    }
  });
}

export default app;
