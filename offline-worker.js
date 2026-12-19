self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        files.map((url) => new Request(url, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("jhoco-shell-") && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if (e.request.mode === "navigate" && url.pathname === "/") {
    e.respondWith(fetch(e.request).catch(() => caches.match("/")));
  } else if (files.includes(url.pathname)) {
    e.respondWith(
      caches.match(url.pathname).then((hit) => hit || fetch(e.request)),
    );
  }
});
