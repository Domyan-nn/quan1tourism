import type { Language, PublicTour, TourSummary } from "./index.ts";

// A downloaded tour is a published release snapshot: route, every enabled
// narration language and stop images. Map tiles are deliberately excluded.
export interface OfflineTourPackage {
  version: 1;
  tour: PublicTour;
  languages: Language[];
  saved_at: number;
  bytes: number;
  images: string[];
  missing_images: number;
  // Native apps: local file name of each saved image, keyed by image URL.
  files?: Record<string, string>;
}
export type OfflineTourStatus = "none" | "current" | "outdated";

export const OFFLINE_TOUR_LIMIT = 20;

export function offlineTourKey(tourId: string): string {
  return `quan1.offline-tour.${encodeURIComponent(tourId)}`;
}

export function offlineImageSources(tour: Pick<PublicTour, "stops">, mediaUrl: (id: string) => string): string[] {
  const urls = tour.stops.map(({ poi }) => poi.image_id ? mediaUrl(poi.image_id) : poi.source?.image_url ?? "")
    .filter(url => url.startsWith("/") || /^https?:\/\//.test(url));
  return [...new Set(urls)];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Device storage is untrusted; reject anything that is not a complete package.
export function parseOfflineTourPackage(value: unknown, tourId?: string): OfflineTourPackage | null {
  try {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    if (!isObject(data) || data.version !== 1 || !isObject(data.tour)) return null;
    const tour = data.tour;
    if (typeof tour.id !== "string" || !tour.id || (tourId !== undefined && tour.id !== tourId) ||
      typeof tour.release_id !== "string" || !tour.release_id || typeof tour.name !== "string" ||
      !Array.isArray(tour.stops) || !tour.stops.length ||
      tour.stops.some(stop => !isObject(stop) || !isObject(stop.poi) || typeof stop.poi.id !== "string" ||
        typeof stop.poi.name !== "string" || !isObject(stop.poi.translations)) ||
      !Array.isArray(data.languages) ||
      data.languages.some(language => !isObject(language) || typeof language.code !== "string" ||
        typeof language.speech_locale !== "string") ||
      typeof data.saved_at !== "number" || !Number.isFinite(data.saved_at) ||
      typeof data.bytes !== "number" || !Number.isFinite(data.bytes) || data.bytes < 0 ||
      !Array.isArray(data.images) || data.images.some(url => typeof url !== "string") ||
      typeof data.missing_images !== "number" ||
      (data.files !== undefined && (!isObject(data.files) ||
        Object.values(data.files).some(name => typeof name !== "string" || !/^[a-f0-9]{16,64}$/.test(name))))) return null;
    return data as unknown as OfflineTourPackage;
  } catch { return null; }
}

export function createOfflineTourPackage(tour: PublicTour, languages: Language[], images: string[],
  imageBytes: number, missingImages: number, now = Date.now(), files?: Record<string, string>): OfflineTourPackage {
  const base = { version: 1 as const, tour, languages, saved_at: now, images, missing_images: missingImages,
    ...(files ? { files } : {}) };
  return { ...base, bytes: imageBytes + new TextEncoder().encode(JSON.stringify(base)).length };
}

export function offlineTourStatus(saved: OfflineTourPackage | null,
  current?: Pick<TourSummary, "release_id"> | null): OfflineTourStatus {
  if (!saved) return "none";
  return current && current.release_id !== saved.tour.release_id ? "outdated" : "current";
}

export function offlineTourSummary(saved: OfflineTourPackage): TourSummary {
  const { stops: _stops, ...summary } = saved.tour;
  return { ...summary, stop_count: saved.tour.stops.length };
}

// Images can be shared by several downloaded routes; only delete orphans.
export function orphanedImages(removed: OfflineTourPackage, remaining: OfflineTourPackage[]): string[] {
  const kept = new Set(remaining.flatMap(item => item.images));
  return removed.images.filter(url => !kept.has(url));
}

export function formatBytes(bytes: number, uiLocale: string): string {
  const format = new Intl.NumberFormat(uiLocale === "vi" ? "vi-VN" : "en-GB", { maximumFractionDigits: 1 });
  if (bytes < 1024 * 1024) return `${format.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${format.format(bytes / 1024 / 1024)} MB`;
}
