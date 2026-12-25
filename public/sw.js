// Keeps Record Room on the device so it opens instantly and works without a connection.
// Built files (their names change with every build), covers and icons come from the device first.
// Everything else (the page, the baked lighting, textures) is checked online first, so an update always arrives:
// an old baked-lighting file kept on the device made the room fall back to slow live shadows (Dec 18).
// But not at any price: when the connection stays silent, or the server answers with an error, the copy on the device is used.
const CACHE = 'record-room-v2';
const PATIENCE = 4000, QUIET = 30000;   // ms a silent connection gets, and ms it is then taken as silent, so the files after the page do not each wait again
let quietUntil = 0;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(['./manifest.webmanifest', './icon-180.png', './icon-512.png']); if (!await c.match('./')) await c.add('./'); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {   // only our own older copies: other sites can share this address
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('record-room-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const put = (req, r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; };
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // Spotify and everything else go straight to the network
  const fixed = /\/assets\/|\/covers\/|\/icon-\d+\.png$/.test(url.pathname);   // never change under the same name
  if (fixed) { e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => put(req, r)))); return; }
  // 'no-cache' asks the server every time (a quick 'not modified' when nothing changed): the browser's own copy of the page
  // can otherwise be up to 10 minutes old on GitHub Pages, so a just-deployed update did not show on the next open (Dec 19)
  const nav = req.mode === 'navigate';
  e.respondWith((async () => {
    const kept = caches.match(nav ? './' : req), off = new AbortController();
    if (Date.now() < quietUntil && await kept) return kept;
    const asked = fetch(nav ? url.href : req, {cache: 'no-cache', signal: off.signal, ...(nav ? {credentials: 'same-origin'} : {})});
    let timer; const silence = new Promise(res => { timer = setTimeout(async () => { if (await kept) { quietUntil = Date.now() + QUIET; off.abort(); res(null); } }, PATIENCE); });   // with nothing on the device there is only waiting
    const r = await Promise.race([asked.catch(() => null), silence]); clearTimeout(timer);
    if (r && r.ok) { if (nav) { const k = keepPage(r.clone()).catch(() => {}); try { e.waitUntil(k); } catch (x) {} } else put(req, r); return r; }
    return await kept || r || asked;
  })());
});
// a new page replaces the one on the device only once its script is there too. When the connection dropped in between,
// the page was kept without it, and the app did not open at all without a connection
async function keepPage(r) {
  const c = await caches.open(CACHE), need = [...(await r.clone().text()).matchAll(/"(\.\/assets\/[^"]+)"/g)].map(m => new URL(m[1], self.registration.scope).href);
  for (let i = 0; i < 60; i++) {   // the page is asking for it right now
    if ((await Promise.all(need.map(u => c.match(u, {ignoreVary: true})))).every(Boolean)) return c.put('./', r);   // by its address alone: browsers differ in what else they compare
    await new Promise(res => setTimeout(res, 500));
  }
}
