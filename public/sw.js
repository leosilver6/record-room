// Keeps Record Room on the device so it opens instantly and works without a connection.
// Built files (their names change with every build), covers and icons come from the device first.
// Everything else (the page, the baked lighting, textures) is checked online first, so an update always arrives:
// an old baked-lighting file kept on the device made the room fall back to slow live shadows (Dec 18).
const CACHE = 'record-room-v2';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './manifest.webmanifest', './icon-180.png', './icon-512.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const put = (req, r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; };
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // Spotify and everything else go straight to the network
  const fixed = /\/assets\/|\/covers\/|\/icon-\d+\.png$/.test(url.pathname);   // never change under the same name
  if (fixed) { e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => put(req, r)))); return; }
  e.respondWith(fetch(req).then(r => put(req.mode === 'navigate' ? './' : req, r)).catch(() => caches.match(req.mode === 'navigate' ? './' : req)));
});
