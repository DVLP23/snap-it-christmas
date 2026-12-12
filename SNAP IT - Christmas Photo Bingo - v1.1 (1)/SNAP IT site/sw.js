// SNAP IT! offline shell: the app opens even with a weak signal. Game data always comes live from the server.
const V = "snapit-v2", SHELL = ["./", "index.html", "app.css", "config.js", "vendor/supabase.js", "vendor/qrcode.js", "core/bingo.js", "core/media.js", "core/api.js", "themes/christmas/theme.js", "themes/christmas/challenges.js", "app-core.js", "app-player.js", "app-host.js", "app-tv.js", "app-owner.js", "manifest.webmanifest", "icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())) });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())) });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // network first, so updates show up straight away; the saved copy is only a fallback
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
