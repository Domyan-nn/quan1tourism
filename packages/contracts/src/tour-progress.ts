import type { PublicTour, TourProgress } from "./index.ts";

type Route = Pick<PublicTour, "id" | "release_id" | "stops">;

const RUN_ID = /^[a-f0-9]{32}$/;

export function tourProgressKey(tourId: string): string {
  return `quan1.tour-progress.${encodeURIComponent(tourId)}`;
}

// A run identifies one attempt at a tour for idempotent journey measurement.
// Callers pass platform randomness; contracts stay free of platform APIs.
export function createRunId(randomBytes: Uint8Array): string {
  if (randomBytes.length < 16) throw new Error("A run id needs 16 random bytes.");
  return Array.from(randomBytes.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function createTourProgress(tour: Route, now = Date.now(), runId?: string): TourProgress {
  return {
    version: 1, tour_id: tour.id, release_id: tour.release_id, current_index: 0,
    completed_stop_ids: [], status: "in_progress", updated_at: now,
    ...(runId && RUN_ID.test(runId) ? { run_id: runId } : {}),
  };
}

// Device storage is untrusted and a route revision must never inherit another
// release's progress, even when both happen to contain the same POI ids.
export function parseTourProgress(value: unknown, tour: Route): TourProgress | null {
  try {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    if (!data || typeof data !== "object" || Array.isArray(data) || !tour.stops.length) return null;
    const p = data as Record<string, unknown>;
    if (p.version !== 1 || p.tour_id !== tour.id || p.release_id !== tour.release_id ||
      !Number.isInteger(p.current_index) || (p.current_index as number) < 0 ||
      (p.current_index as number) >= tour.stops.length ||
      (p.status !== "in_progress" && p.status !== "completed") ||
      typeof p.updated_at !== "number" || !Number.isFinite(p.updated_at) || p.updated_at < 0 ||
      !Array.isArray(p.completed_stop_ids) || p.completed_stop_ids.length > tour.stops.length) return null;
    const ids = new Set(tour.stops.map(stop => stop.poi.id));
    const complete = p.completed_stop_ids;
    if (complete.some(id => typeof id !== "string" || !ids.has(id)) ||
      new Set(complete).size !== complete.length ||
      (p.status === "completed") !== (complete.length === tour.stops.length)) return null;
    return {
      version: 1, tour_id: tour.id, release_id: tour.release_id,
      current_index: p.current_index as number,
      completed_stop_ids: tour.stops.map(stop => stop.poi.id).filter(id => complete.includes(id)),
      status: p.status, updated_at: p.updated_at,
      // Progress saved before journey measurement keeps working, untracked.
      ...(typeof p.run_id === "string" && RUN_ID.test(p.run_id) ? { run_id: p.run_id } : {}),
    };
  } catch { return null; }
}

export function selectTourStop(tour: Route, progress: TourProgress, index: number, now = Date.now()): TourProgress {
  const current = parseTourProgress(progress, tour) ?? createTourProgress(tour, now);
  if (!Number.isInteger(index) || index < 0 || index >= tour.stops.length) return current;
  return { ...current, current_index: index, updated_at: now };
}

export function completeTourStop(tour: Route, progress: TourProgress, now = Date.now()): TourProgress {
  const current = parseTourProgress(progress, tour) ?? createTourProgress(tour, now);
  const stop = tour.stops[current.current_index];
  if (!stop || current.status === "completed") return current;
  const completed = new Set([...current.completed_stop_ids, stop.poi.id]);
  const order = tour.stops.map((_, index) => index);
  const next = [...order.slice(current.current_index + 1), ...order.slice(0, current.current_index)]
    .find(index => !completed.has(tour.stops[index].poi.id));
  return {
    ...current, current_index: next ?? current.current_index,
    completed_stop_ids: tour.stops.map(item => item.poi.id).filter(id => completed.has(id)),
    status: completed.size === tour.stops.length ? "completed" : "in_progress", updated_at: now,
  };
}
