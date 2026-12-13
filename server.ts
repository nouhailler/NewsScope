/**
 * NewsScope Wire — Serveur Node.js & Proxy de Production
 *
 * Fournit :
 * 1. La route proxy /api/gdelt vers https://api.gdeltproject.org/api/v2/doc/doc
 *    avec validation stricte des paramètres, en-têtes CORS, cache mémoire (60s),
 *    protection anti-rafale serveur (5s) et timeout (9.5s).
 * 2. La distribution des fichiers statiques de production (dist/) et le fallback SPA.
 */

import express from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildValidatedGdeltTargetUrl, PROXY_CORS_HEADERS } from './shared/gdeltProxy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Cache mémoire serveur simple pour soulager le rate-limit GDELT
const responseCache = new Map<string, { body: string; timestamp: number }>();
const CACHE_TTL_MS = 60 * 1000; // 1 minute
const SERVER_MIN_INTERVAL_MS = 5000; // Cooldown minimal 5s vers l'amont GDELT
let lastUpstreamRequestMs = 0;

export function resetServerProxyStateForTests(): void {
  responseCache.clear();
  lastUpstreamRequestMs = 0;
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
  const validation = buildValidatedGdeltTargetUrl(req.query as Record<string, unknown>);
  if (!validation.ok) {
    return res.status(validation.status).json({ error: validation.error });
  }

  // Vérification du cache mémoire serveur
  const cached = responseCache.get(validation.cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.setHeader('X-Cache-Status', 'HIT');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(cached.body);
  }

  // Protection anti-rafale vers GDELT (uniquement lorsque le cache n'est pas servi)
  const elapsed = Date.now() - lastUpstreamRequestMs;
  if (lastUpstreamRequestMs > 0 && elapsed < SERVER_MIN_INTERVAL_MS) {
    const retrySecs = Math.max(1, Math.ceil((SERVER_MIN_INTERVAL_MS - elapsed) / 1000));
    res.setHeader('Retry-After', String(retrySecs));
    res.setHeader('X-Cache-Status', 'BYPASS');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(429).json({
      error: 'Rate limit proxy serveur actif',
      message: `Veuillez patienter ${retrySecs} seconde(s) avant la prochaine requête non cachée vers GDELT.`,
    });
  }

  lastUpstreamRequestMs = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9500);

  try {
    const upstream = await fetch(validation.targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'NewsScope-Production-Edge-Proxy/2.0',
        Accept: 'application/json, text/plain, */*',
      },
    });

    clearTimeout(timeout);
    const bodyText = await upstream.text();

    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get('Retry-After') || '5';
      res.setHeader('Retry-After', retryAfter);
      res.setHeader('X-Cache-Status', 'MISS');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(429).json({
        error: 'GDELT 429 Too Many Requests',
        message: bodyText.slice(0, 200) || 'Limite de débit GDELT atteinte.',
      });
    }

    if (!upstream.ok) {
      res.setHeader('X-Cache-Status', 'MISS');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(upstream.status >= 500 ? 502 : upstream.status).json({
        error: `Erreur amont GDELT HTTP ${upstream.status}`,
        message: upstream.statusText || 'Réponse amont invalide',
      });
    }

    // Valide que la réponse est bien du JSON avant de renvoyer 200 et de mettre en cache
    try {
      JSON.parse(bodyText);
    } catch {
      res.setHeader('X-Cache-Status', 'MISS');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({
        error: 'Réponse GDELT invalide',
        message: 'Le serveur amont n’a pas renvoyé de JSON valide.',
      });
    }

    responseCache.set(validation.cacheKey, { body: bodyText, timestamp: Date.now() });
    res.status(200);
    res.setHeader('X-Cache-Status', 'MISS');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(bodyText);
  } catch (err: any) {
    clearTimeout(timeout);
    const isTimeout = err?.name === 'AbortError';
    res.setHeader('X-Cache-Status', 'MISS');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(isTimeout ? 504 : 502).json({
      error: isTimeout ? 'Gateway Timeout vers GDELT' : 'Bad Gateway vers GDELT',
      message: isTimeout
        ? 'GDELT n’a pas répondu dans le délai imparti (9.5s).'
        : 'Impossible de joindre le service amont GDELT.',
    });
  }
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
  });
}

export default app;
