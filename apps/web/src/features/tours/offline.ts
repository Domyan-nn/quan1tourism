import { mediaUrl } from "@quan1/api-client";
import {
  OFFLINE_TOUR_LIMIT, createOfflineTourPackage, offlineImageSources, orphanedImages, parseOfflineTourPackage,
  type Language, type OfflineTourPackage, type PublicTour,
} from "@quan1/contracts";

// Shared with public/sw.js, which serves the saved images from this cache.
const CACHE = "quan1-offline-tours-v1";
// Synthetic keys: these URLs are only ever read from Cache Storage.
const PACKAGES = "/offline-tours/";

export class OfflineLimitError extends Error {}

export function offlineSupported(): boolean {
  return typeof caches !== "undefined";
}

function packageKey(tourId: string) {
  return new URL(`${PACKAGES}${encodeURIComponent(tourId)}.json`, location.href).href;
}

function absolute(url: string) {
  return new URL(url, location.href).href;
}

export async function listOfflineTours(): Promise<OfflineTourPackage[]> {
  if (!offlineSupported()) return [];
  const cache = await caches.open(CACHE);
  const keys = (await cache.keys()).filter(request => new URL(request.url).pathname.startsWith(PACKAGES));
  const saved = await Promise.all(keys.map(async request =>
    parseOfflineTourPackage(await (await cache.match(request))?.json().catch(() => null))));
  return saved.filter((item): item is OfflineTourPackage => !!item).sort((a, b) => b.saved_at - a.saved_at);
}

export async function readOfflineTour(tourId: string): Promise<OfflineTourPackage | null> {
  if (!offlineSupported()) return null;
  const response = await (await caches.open(CACHE)).match(packageKey(tourId));
  return parseOfflineTourPackage(await response?.json().catch(() => null), tourId);
}

export async function saveOfflineTour(tour: PublicTour, languages: Language[]): Promise<OfflineTourPackage> {
  const cache = await caches.open(CACHE);
  const existing = await listOfflineTours();
  const previous = existing.find(item => item.tour.id === tour.id);
  if (!previous && existing.length >= OFFLINE_TOUR_LIMIT) throw new OfflineLimitError();
  // Ask once; browsers may still evict storage under pressure.
  void navigator.storage?.persist?.().catch(() => false);
  let bytes = 0;
  let missing = 0;
  const images: string[] = [];
  for (const url of offlineImageSources(tour, mediaUrl)) {
    try {
      const response = await fetch(url, url.startsWith("/") ? { credentials: "same-origin" } : { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      await cache.put(absolute(url), new Response(blob, {
        headers: { "Content-Type": response.headers.get("Content-Type") || blob.type || "image/jpeg" },
      }));
      bytes += blob.size;
      images.push(absolute(url));
    } catch (error) {
      if (error instanceof DOMException && error.name === "QuotaExceededError") throw error;
      // The route and stories remain usable; the screen reports missing images.
      missing += 1;
    }
  }
  const saved = createOfflineTourPackage(tour, languages, images, bytes, missing);
  await cache.put(packageKey(tour.id), new Response(JSON.stringify(saved), {
    headers: { "Content-Type": "application/json" },
  }));
  if (previous) {
    const others = existing.filter(item => item.tour.id !== tour.id);
    for (const url of orphanedImages(previous, [...others, saved])) await cache.delete(url);
  }
  return saved;
}

export async function removeOfflineTour(tourId: string): Promise<void> {
  if (!offlineSupported()) return;
  const cache = await caches.open(CACHE);
  const existing = await listOfflineTours();
  const removed = existing.find(item => item.tour.id === tourId);
  await cache.delete(packageKey(tourId));
  if (removed) {
    for (const url of orphanedImages(removed, existing.filter(item => item.tour.id !== tourId))) await cache.delete(url);
  }
}
