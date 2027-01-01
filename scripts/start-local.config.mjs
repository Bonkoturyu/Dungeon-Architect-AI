import { defineConfig } from 'vite';

import { resolveNebiusLocalApiBase, NEBIUS_LOCAL_API_DISABLED, isNebiusUiApiRequestAllowed } from './nebius-local-isolation.mjs';

const localBackend = resolveNebiusLocalApiBase();

export default defineConfig({
  plugins: [{
    name: 'nebius-local-isolation',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        if (!isNebiusUiApiRequestAllowed(req.headers)) {
          res.writeHead(403, { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' });
          res.end(JSON.stringify({ok:false,error:{code:'ORIGIN_NOT_ALLOWED'}}));
          return;
        }
        if (!localBackend) {
          res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          res.end(NEBIUS_LOCAL_API_DISABLED);
          return;
        }
        next();
      });
    },
  }],
  server: {
    proxy: localBackend ? { '/api': {
      target: localBackend,
      changeOrigin: true,
      followRedirects: false,
      configure(proxy) {
        proxy.on('proxyReq', (request) => request.removeHeader('origin'));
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
