// Vite injects the exact production build assets and cache version. No
// Jellyfin requests, authentication responses or video streams are cached.
const BUILD = "__VEIL_OFFLINE_BUILD__";
const ASSETS = /* __VEIL_OFFLINE_ASSETS__ */ [];
const CACHE = "veil-shell-" + BUILD;
const paths = new Set(ASSETS);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    if (ASSETS.length) {
      const cache = await caches.open(CACHE);
      await cache.addAll(ASSETS.map(path => new Request(path, { cache: "reload" })));
    }
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("veil-shell-") && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (!ASSETS.length || request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/jf/") || ["/login", "/logout", "/quick"].some(path => url.pathname === path || url.pathname.startsWith(path + "/"))) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    // Use the shell from the same build as this worker; mixing different HTML
    // and JS asset versions would break an offline launch after an update.
    event.respondWith(caches.open(CACHE).then(cache => cache.match("/")).then(cached => cached || fetch(request)));
  } else if (paths.has(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(cached => cached || fetch(request)));
  }
});
