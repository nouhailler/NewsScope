import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { fetchAllFeeds, type NewsResponse } from './shared/feeds.ts';

/** En développement, /api/news est servi par le même code que le Worker (cache mémoire de 10 min). */
function newsDevApi(): Plugin {
  let cached: { at: number; data: NewsResponse } | null = null;
  return {
    name: 'newsscope-news-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/news', async (_req, res) => {
        if (!cached || Date.now() - cached.at > 10 * 60 * 1000) {
          const data = await fetchAllFeeds();
          if (data.sources.some((s) => s.ok)) cached = { at: Date.now(), data };
          else {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(data));
            return;
          }
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(cached.data));
      });
    },
  };
}

export default defineConfig(() => ({
  plugins: [react(), tailwindcss(), newsDevApi()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
}));
