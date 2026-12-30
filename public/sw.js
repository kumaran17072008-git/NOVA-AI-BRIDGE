const CACHE = "nova-bridge-shell-v2";
const SHELL = ["/", "/styles.css", "/app.js", "/manifest.webmanifest"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname === "/health" || url.pathname === "/mcp") return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
