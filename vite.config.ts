import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes a service worker that saves every built file, so the app opens offline. */
function offline(): Plugin {
  return {
    name: 'date-planner-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Built file names contain a content hash, so a new build gets a new cache name.
      const files = Object.keys(bundle).filter((file) => file !== 'index.html').sort();
      const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 12);
      const urls = ['./', './icon.svg', './manifest.webmanifest', ...files.map((file) => `./${file}`)];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'date-planner-${version}';
const FILES = ${JSON.stringify(urls)};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('date-planner-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
// Hosts often send "Vary: Origin", which would hide saved scripts. The files never vary.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./', { ignoreVary: true })));
  } else {
    event.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request)));
  }
});
`,
      });
    },
  };
}

export default defineConfig({ base: './', plugins: [react(), offline()] });
