import { defineConfig } from 'vite';

import { resolveNebiusLocalApiBase, NEBIUS_LOCAL_API_DISABLED } from './nebius-local-isolation.mjs';

const localBackend = resolveNebiusLocalApiBase();

export default defineConfig({
  plugins: [{
    name: 'nebius-local-isolation',
    configureServer(server) {
      if (!localBackend) server.middlewares.use('/api', (_req, res) => {
        res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(NEBIUS_LOCAL_API_DISABLED);
      });
    },
  }],
  server: {
    proxy: localBackend ? { '/api': {
      target: localBackend,
      changeOrigin: true,
      followRedirects: false,
      configure(proxy) {
        proxy.on('proxyRes', (response) => {
          if (response.statusCode >= 300 && response.statusCode < 400) {
            response.statusCode = 502;
            response.statusMessage = 'Nebius local backend redirect blocked';
            delete response.headers.location;
          }
        });
      },
    } } : {},
  },
});
