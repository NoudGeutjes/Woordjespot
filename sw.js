/* Woordjespot service worker: app werkt als 'echte' app op het beginscherm.
   Altijd eerst het netwerk (zodat updates direct binnenkomen), cache alleen als reserve.
   Sinds v56 ook meldingen (Web Push): tonen en bij een tik de app openen. */
const CACHE = "woordjespot-v65";
const SHELL = ["./", "index.html", "app.css?v=65", "js/basis.js?v=65", "js/uitleg.js?v=65", "js/schermen.js?v=65", "js/oefenen.js?v=65", "js/beheer.js?v=65", "js/lijstopslag.js?v=65", "js/meldingen.js?v=65", "js/koppelen.js?v=65", "js/acties.js?v=65", "app.js?v=65", "vendor/supabase.js", "vendor/qrcode.js?v=65", "manifest.webmanifest", "icons/icon-192.png", "icons/logo.png", "icons/logo-klein.png", "icons/taalpatroon.svg"];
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

/* ---------- meldingen (v56) ---------- */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Woordjespot", {
    body: d.body || "", icon: "icons/icon-192.png", badge: "icons/badge-96.png", lang: "nl",
    tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || "./" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    // v64: een al geopende app krijgt het adres door (bijv. #telefoons: een telefoon wil meedoen)
    if (open) { try { open.postMessage({ type: "open-url", url }); } catch {} return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
