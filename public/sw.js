// Minimal pass-through service worker so browsers offer PWA installation
// without caching Jellyfin API responses, tokens, or media streams.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Always let the network handle requests directly.
});
