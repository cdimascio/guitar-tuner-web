import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { pages } from './src/pages.js';

// Only known pages get a document. Dev needs Vite's shared source entry,
// while preview must serve the corresponding prerendered HTML.
const routes = new Set(pages.map(page => page.path));
function serveTuner(server, dev) {
  server.middlewares.use((req, res, next) => {
    const [uri] = req.url.split('?');
    if (uri !== '/tuner' && !uri.startsWith('/tuner/')) return next();
    const path = uri.replace(/\/index\.html$|\/?$/, '/');
    if (path !== '/tuner/stringline/' && path !== '/tuner/support/' && !routes.has(path)) {
      if (/^\/tuner\/(assets\/[\w.-]+|sw\.js|manifest\.webmanifest|stringline-(180|192|512)\.png|favicon\.svg|social-card\.png|privacy\.html|sitemap\.xml)$/.test(uri)
        || (dev && /^\/tuner\/(@|src\/|node_modules\/)/.test(uri))) return next();
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Tuning not found</title><h1>Tuning not found</h1><a href="/tuner/">Explore Stringline tunings</a>');
      return;
    }
    const query = req.url.slice(uri.length);
    if (uri !== path) {
      res.writeHead(301, { Location: path + query });
      res.end();
      return;
    }
    req.url = (dev && routes.has(path) ? '/tuner/' : path) + 'index.html' + query;
    next();
  });
}

export default defineConfig({
  plugins: [react(), {
    name: 'stringline-routes',
    configureServer: server => serveTuner(server, true),
    configurePreviewServer: server => serveTuner(server, false),
  }],
  appType: 'mpa',
  base: '/tuner/',
});
