// Keeps the app opening with no internet. Shop data lives in IndexedDB, never here.
const CACHE = "vyora-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

// The first page load happens before this worker is in charge, so the page tells it which files it used.
self.addEventListener("message", (e) => {
  if (!Array.isArray(e.data?.keep)) return;
  const urls = e.data.keep.filter((u) => new URL(u, location.origin).origin === location.origin);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(urls.map(async (u) => { if (!(await c.match(u))) await c.add(u); }))));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    // File names change with their content, so a saved copy is always right.
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
      return res;
    })));
  } else if (e.request.mode === "navigate" && url.pathname === "/app") {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok && !res.redirected) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put("/app", copy))); }
      return res;
    }).catch(async () => (await caches.match("/app")) ?? Response.error()));
  }
});
