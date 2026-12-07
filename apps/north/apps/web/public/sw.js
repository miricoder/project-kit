/* NORTH service worker: caches the versioned app shell and static assets only.
   It never caches API responses or anything under /v1/ (spec §05). Record data lives in the
   encrypted IndexedDB vault, not here. */
const VERSION = "north-shell-__BUILD__";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./apple-touch-icon.png"];

async function precache() {
  const cache = await caches.open(VERSION);
  await cache.addAll(SHELL);
  // Discover hashed assets from the shell, then the fonts the stylesheet references.
  const html = await (await fetch("./index.html", { cache: "no-store" })).text();
  const assets = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => "./" + m[1]);
  await cache.addAll(assets);
  for (const css of assets.filter((a) => a.endsWith(".css"))) {
    const text = await (await fetch(css)).text();
    const fonts = [...text.matchAll(/url\(\.?\/?([^)]+\.woff2)\)/g)].map((m) => "./assets/" + m[1].replace(/^assets\//, ""));
    await cache.addAll([...new Set(fonts)]);
  }
}

self.addEventListener("install", (e) => { e.waitUntil(precache().then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("north-shell-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/v1/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match("./index.html", { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && url.pathname.includes("/assets/")) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});
// Tapping a reminder opens NORTH where it belongs (goals or plan); older ones open Today.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const r = e.notification.data && e.notification.data.route;
  const route = typeof r === "string" && /^#\/[a-z]+$/.test(r) ? r : "#/today";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) { c.navigate?.(new URL("./" + route, self.registration.scope).href); return c.focus(); }
    return self.clients.openWindow(new URL("./" + route, self.registration.scope).href);
  }));
});
