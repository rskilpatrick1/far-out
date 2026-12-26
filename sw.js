"use strict";
// Generated from the web files by tools/build_web.py.
importScripts("./offline-assets.js");

const scope = self.registration.scope;
const prefix = "far-out:" + scope + ":";
const version = prefix + self.release.version;
const assets = new Map(Object.entries(self.release.files).map(([path, integrity]) =>
  [new URL(path, scope).href, integrity]));
const page = new URL("index.html", scope).href;
const requestFor = (url) => new Request(url, {
  cache: "reload", integrity: assets.get(url), redirect: "error", credentials: "omit",
});

// Cache.addAll commits the set atomically. A partial or mixed deployment must
// never replace the last complete copy, even when a connection drops midway.
async function populate() {
  const cache = await caches.open(version);
  await cache.addAll(Array.from(assets.keys(), requestFor));
}
self.addEventListener("install", (event) => event.waitUntil(populate()));
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  // An update waits for open maps to close so it cannot interrupt music or a flight.
  const names = await caches.keys();
  await Promise.all(names.filter((key) => key.startsWith(prefix) && key !== version)
    .map((key) => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (!port || !["check", "repair"].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    try {
      if (event.data.type === "repair") await populate();
      const keys = new Set((await (await caches.open(version)).keys()).map((r) => r.url));
      port.postMessage({ ready: Array.from(assets.keys()).every((key) => keys.has(key)) });
    } catch {
      port.postMessage({ ready: false });
    }
  })());
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(scope)) return;
  const url = new URL(req.url);
  url.search = url.hash = "";
  const key = url.href === scope ? page : url.href;
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    const cached = await caches.match(key, { cacheName: version }).catch(() => null);
    return cached || fetch(req);
  })());
});
