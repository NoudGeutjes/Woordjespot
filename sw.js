/* Woordjespot service worker: app werkt als 'echte' app op het beginscherm.
   Altijd eerst het netwerk (zodat updates direct binnenkomen), cache alleen als reserve. */
const CACHE = "woordjespot-v27";
const SHELL = ["./", "index.html", "app.css?v=27", "js/basis.js?v=27", "js/uitleg.js?v=27", "js/schermen.js?v=27", "js/oefenen.js?v=27", "js/beheer.js?v=27", "js/acties.js?v=27", "app.js?v=27", "vendor/supabase.js", "manifest.webmanifest", "icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Pagina's altijd bij de server navragen (niet de browsercache gebruiken), zodat een nieuwe versie meteen zichtbaar is
  e.respondWith(fetch(req, req.mode === "navigate" ? { cache: "no-cache" } : undefined).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match("./"))));
});
