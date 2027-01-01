/**
 * Cloudflare Pages : sert /api/* avec le même code que le Worker (worker/index.ts).
 * Sans ce fichier, un déploiement Pages renvoie index.html (HTTP 200) à la place des articles.
 * Ignoré par `wrangler deploy` (Workers).
 */
import worker, { type WorkerEnv } from '../../worker/index';

interface PagesContext {
  request: Request;
  env: WorkerEnv;
  waitUntil(promise: Promise<unknown>): void;
}

export const onRequest = (context: PagesContext): Promise<Response> =>
  worker.fetch(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) });
