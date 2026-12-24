/* School Fee Manager service worker (Phase 5 PWA).
 *
 * Offline shell basics only:
 * - Precaches the static shell (home, parent portal, manifest, icons).
 * - Navigations are network-first, falling back to the cached shell
 *   when offline, so a fresh deploy is never masked by a stale page.
 * - Static build assets (/_next/static/, /icons/) are cache-first.
 * - API and auth responses are NEVER cached: any /api/ request (and any
 *   non-GET request) goes straight to the network, so fee, homework,
 *   leave and login data can never be served stale or leak between
 *   users on a shared device.
 */
const CACHE = "sfm-shell-v1";
const SHELL = [
  "/",
  "/parent",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Never cache API/auth traffic or anything that changes data.
  if (
    event.request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    url.origin !== self.location.origin
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Navigations: network-first, cached shell when offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() =>
          caches.match(event.request).then(
            (cached) => cached || caches.match("/parent") || caches.match("/")
          )
        )
    );
    return;
  }

  // Static assets: cache-first, then network (and cache the result).
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
            return response;
          })
      )
    );
    return;
  }

  event.respondWith(fetch(event.request));
});
