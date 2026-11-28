import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

// Only build-owned, public files enter this cache. No runtime/API/photo caching.
function publicShell(): Plugin {
  return {
    name: 'bloomverse-public-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg',
        ...Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => '/' + name)];
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = 'bloomverse-shell-' + ${JSON.stringify(Object.keys(bundle).sort().join('|'))};
const ASSETS = ${JSON.stringify(files)};
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('bloomverse-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const shellRoute = url.pathname === '/' || url.pathname === '/auth' || url.pathname.startsWith('/demo/');
  if (event.request.mode === 'navigate' && shellRoute) {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match('/index.html'))));
  } else if (ASSETS.includes(url.pathname)) {
    // Public immutable build files may be requested with different Origin headers.
    // Ignore Vary only inside this strict same-origin precache allowlist.
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname, { ignoreVary: true })).then(cached => cached || fetch(event.request)));
  }
});` });
    },
  };
}

export default defineConfig({
  plugins: [react(), publicShell()],
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'], include: ['tests/**/*.test.{ts,tsx}'], restoreMocks: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
