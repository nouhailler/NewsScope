import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { createGdeltProxyCore } from './shared/gdeltProxyCore';

/**
 * En développement, /api/gdelt passe par le même cœur de proxy que la production
 * (validation, réparation du JSON GDELT, file d'attente 1 req / 5 s, cache 60 s).
 */
function gdeltDevProxy(): Plugin {
  const core = createGdeltProxyCore({ engine: 'vite-dev' });
  return {
    name: 'newsscope-gdelt-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/gdelt', async (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const result = await core.handle(url.searchParams);
        res.statusCode = result.status;
        Object.entries(result.headers).forEach(([k, v]) => res.setHeader(k, v));
        res.end(result.body);
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), gdeltDevProxy()],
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
  };
});
