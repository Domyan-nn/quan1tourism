import { Directory, File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import {
  OFFLINE_TOUR_LIMIT, createOfflineTourPackage, offlineImageSources, parseOfflineTourPackage,
  type Language, type OfflineTourPackage, type PublicPoi, type PublicTour,
} from "@quan1/contracts";
import { imageUrl } from "../../services/api";

// One folder per tour: package.json plus its images. Downloads are written to a
// ".partial" folder and renamed only when complete, so a crash cannot leave a
// half-saved tour that looks usable.
const ROOT = new Directory(Paths.document, "offline-tours");
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export class OfflineLimitError extends Error {}

function folder(tourId: string, partial = false) {
  if (!SAFE_ID.test(tourId)) throw new Error("Unsupported tour id");
  return new Directory(ROOT, partial ? `${tourId}.partial` : tourId);
}

async function fileName(url: string) {
  return (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, url)).slice(0, 32);
}

async function readPackage(directory: Directory, tourId?: string) {
  const file = new File(directory, "package.json");
  if (!file.exists) return null;
  return parseOfflineTourPackage(await file.text().catch(() => null), tourId);
}

export async function listOfflineTours(): Promise<OfflineTourPackage[]> {
  if (!ROOT.exists) return [];
  const saved = await Promise.all(ROOT.list()
    .filter((entry): entry is Directory => entry instanceof Directory && !entry.name.endsWith(".partial"))
    .map(entry => readPackage(entry, entry.name).catch(() => null)));
  return saved.filter((item): item is OfflineTourPackage => !!item).sort((a, b) => b.saved_at - a.saved_at);
}

export async function readOfflineTour(tourId: string): Promise<OfflineTourPackage | null> {
  const directory = folder(tourId);
  return directory.exists ? readPackage(directory, tourId) : null;
}

export async function saveOfflineTour(tour: PublicTour, languages: Language[]): Promise<OfflineTourPackage> {
  ROOT.create({ intermediates: true, idempotent: true });
  const target = folder(tour.id);
  if (!target.exists && (await listOfflineTours()).length >= OFFLINE_TOUR_LIMIT) throw new OfflineLimitError();
  const partial = folder(tour.id, true);
  if (partial.exists) partial.delete();
  partial.create({ intermediates: true });
  try {
    let bytes = 0;
    let missing = 0;
    const images: string[] = [];
    const files: Record<string, string> = {};
    for (const url of offlineImageSources(tour, imageUrl)) {
      try {
        const name = await fileName(url);
        const file = await File.downloadFileAsync(url, new File(partial, name), { idempotent: true });
        bytes += file.size ?? 0;
        images.push(url);
        files[url] = name;
      } catch {
        // The route and stories remain usable; the screen reports missing images.
        missing += 1;
      }
    }
    const saved = createOfflineTourPackage(tour, languages, images, bytes, missing, Date.now(), files);
    const manifest = new File(partial, "package.json");
    manifest.create({ overwrite: true });
    manifest.write(JSON.stringify(saved));
    if (target.exists) target.delete();
    partial.rename(tour.id);
    return saved;
  } catch (error) {
    if (partial.exists) partial.delete();
    throw error;
  }
}

export async function removeOfflineTour(tourId: string): Promise<void> {
  const directory = folder(tourId);
  if (directory.exists) directory.delete();
}

// Saved image for a stop, or null to fall back to the network address.
export function savedImageUri(saved: OfflineTourPackage | null, poi: PublicPoi): string | null {
  if (!saved?.files) return null;
  const url = poi.image_id ? imageUrl(poi.image_id) : poi.source?.image_url ?? "";
  const name = saved.files[url];
  if (!name) return null;
  const file = new File(folder(saved.tour.id), name);
  return file.exists ? file.uri : null;
}
