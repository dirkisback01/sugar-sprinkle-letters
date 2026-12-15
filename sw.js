// Offline helper: keeps a copy of the app on this device ("the lunchbox").
// The app page itself: try the internet first (to get updates), fall back to the saved copy.
// Pictures, fonts and voice clips: use the saved copy first (they never change).
const APP = 'sugar', V = '25259a56', CORE_CACHE = APP + '-core-' + V, KEEP = APP + '-keep-v1';
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./voice/index.json", "./soundcheck.html"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CORE_CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(APP + '-core-') && k !== CORE_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const isPage = req => req.mode === 'navigate' || /\/(index\.html)?(\?.*)?$/.test(new URL(req.url).pathname + new URL(req.url).search);
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url), same = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !font) return; // e.g. the dictionary: needs the internet, no copy kept
  if (same && (isPage(req) || /\.(webmanifest|json)$/.test(url.pathname))) {
    // internet first, saved copy if offline (or if the internet is too slow)
    e.respondWith((async () => {
      const c = await caches.open(CORE_CACHE);
      try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000); const r = await fetch(req, {signal: ctl.signal, cache: 'no-cache'}); clearTimeout(t); if (r.ok) c.put(isPage(req) ? './index.html' : req, r.clone()); return r; }
      catch (err) { return (await c.match(isPage(req) ? './index.html' : req, {ignoreSearch: true})) || (await caches.match(req, {ignoreSearch: true})) || Response.error(); }
    })());
    return;
  }
  // saved copy first, otherwise fetch and save it for next time
  e.respondWith((async () => {
    const hit = await caches.match(req, {ignoreSearch: !font}); if (hit) return hit;
    try { const r = await fetch(req); if (r.ok || r.type === 'opaque') (await caches.open(KEEP)).put(req, r.clone()); return r; }
    catch (err) { return Response.error(); }
  })());
});
// the page asks us to pack every voice clip in the background
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'pack') return;
  e.waitUntil((async () => {
    const c = await caches.open(KEEP), have = new Set((await c.keys()).map(r => new URL(r.url).pathname));
    const todo = (e.data.files || []).filter(f => !have.has(new URL(f, self.registration.scope).pathname));
    for (let i = 0; i < todo.length; i += 20) await Promise.all(todo.slice(i, i + 20).map(f => fetch(f).then(r => r.ok && c.put(f, r)).catch(() => {})));
  })());
});
