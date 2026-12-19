/* Saigon Stories visitor service worker.
 *
 * Keeps the visitor app shell available offline and serves images that a
 * visitor saved with a tour. API data is never cached here: the tour screen
 * reads its own saved packages, so withdrawn content is not served by stealth.
 * Map tiles are not cached (OpenStreetMap tile policy forbids bulk offline use).
 */
const SHELL = "quan1-shell-v1";
const OFFLINE = "quan1-offline-tours-v1";
const ASSET_LIMIT = 80;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(SHELL);
      const response = await fetch("/", { cache: "no-cache" });
      if (response.ok) {
        const html = await response.clone().text();
        await cache.put("/", response);
        const assets = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]));
        await Promise.all([...assets].map((url) => cache.add(url).catch(() => {})));
      }
    } finally {
      await self.skipWaiting();
    }
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("quan1-shell-") && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function trimAssets(cache) {
  const assets = (await cache.keys()).filter((request) => new URL(request.url).pathname.startsWith("/assets/"));
  for (const request of assets.slice(0, Math.max(0, assets.length - ASSET_LIMIT))) await cache.delete(request);
}

// Network first, so a new deployment is used as soon as it is reachable.
async function appShell(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok && (response.headers.get("Content-Type") || "").includes("text/html")) {
      await cache.put("/", response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match("/");
    if (cached) return cached;
    throw error;
  }
}

// Hashed build files never change, so a cached copy is always correct.
async function buildAsset(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    await trimAssets(cache);
  }
  return response;
}

// Media ids are immutable, so a saved tour image can be served before the network.
async function savedImage(request) {
  const cached = await (await caches.open(OFFLINE)).match(request.url, { ignoreVary: true });
  return cached || fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin && (url.pathname.startsWith("/admin") || url.pathname === "/sw.js")) return;
  if (request.mode === "navigate" && sameOrigin) event.respondWith(appShell(request));
  else if (sameOrigin && url.pathname.startsWith("/assets/")) event.respondWith(buildAsset(request));
  else if (request.destination === "image" && (!sameOrigin || url.pathname.startsWith("/api/v1/media/"))) {
    event.respondWith(savedImage(request));
  }
});
