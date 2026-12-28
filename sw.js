// L'appli s'ouvre sans réseau. En ligne, la version la plus récente passe toujours en premier.
const NOM = 'grand-format-appli', FICHIERS = ['./', 'page.js', 'compare.js', 'conversion.js', 'moteur.js', 'ia.js', 'ia-poids.js', 'tf.js', 'mediabunny.js', 'visage.js', 'visage-plan.js', 'figtree.woff2', 'serif.woff2', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NOM).then(c => c.addAll(FICHIERS))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('.bin')) return; // les .bin sont gardés par ia.js
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(NOM).then(k => k.put(e.request, c))); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
