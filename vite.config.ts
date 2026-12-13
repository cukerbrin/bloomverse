import { characterIds } from './src/features/roster.ts';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Only build-owned, public files enter this cache. No runtime/API/photo caching.
function publicShell(monstera: boolean): Plugin {
  return {
    name: 'bloomverse-public-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Shared room art is public in both builds; only the laboratory route is opt-in.
      const roomAssets = [
        '/monstera/hero-leaf.png', '/monstera/foliage-leaf.png',
        ...characterIds.flatMap(character => [
          `/greenhouse/room-${character}.png`, `/greenhouse/${character}.png`,
        ]),
        ...['fred', 'bella', 'spike'].map(character => `/greenhouse/faces/${character}-skin.png`),
      ];
      const artVersion = createHash('sha256').update(roomAssets.map(path => createHash('sha256').update(readFileSync('public' + path)).digest('hex')).join('|')).digest('hex').slice(0, 16);
      const files = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', ...roomAssets,
        ...Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => '/' + name)];
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = 'bloomverse-shell-' + ${JSON.stringify(artVersion + Object.keys(bundle).sort().join('|'))};
const ASSETS = ${JSON.stringify(files)};
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('bloomverse-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const shellRoute = url.pathname === '/' || url.pathname === '/auth' || url.pathname.startsWith('/demo/') || url.pathname === '/greenhouse' || url.pathname.startsWith('/greenhouse/') ${monstera ? "|| url.pathname === '/labs/monstera' || url.pathname === '/labs/monstera/'" : ''};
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

export default defineConfig(({ mode }) => ({
  plugins: [react(), publicShell(loadEnv(mode, process.cwd(), 'VITE_').VITE_MONSTERA_PREVIEW === '1')],
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'], include: ['tests/**/*.test.{ts,tsx}'], restoreMocks: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
}));
