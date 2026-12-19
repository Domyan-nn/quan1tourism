import type { TourProgress } from "./index.ts";

// Explicit visitor actions only: starting a run, completing a stop, finishing
// the route, or a narration that failed after the visitor pressed play.
export type JourneyKind = "tour_started" | "stop_completed" | "tour_completed" | "playback_error";
export interface JourneyEvent {
  run_id: string;
  release_id: string;
  kind: JourneyKind;
  poi_id?: string;
}
export type JourneySendResult = "sent" | "drop" | "retry";

export const JOURNEY_QUEUE_KEY = "quan1.journey-queue";
export const JOURNEY_QUEUE_LIMIT = 200;
const KINDS = new Set<JourneyKind>(["tour_started", "stop_completed", "tour_completed", "playback_error"]);
const RUN_ID = /^[a-f0-9]{32}$/;

export function journeyKey(event: JourneyEvent): string {
  return [event.run_id, event.release_id, event.kind, event.poi_id ?? ""].join(":");
}

// Compare two saved states of the same device progress. Re-saving identical
// progress yields nothing, so replays and reloads cannot inflate counts.
export function journeyEvents(previous: TourProgress | null, next: TourProgress): JourneyEvent[] {
  const run = next.run_id;
  if (!run) return [];
  const base = { run_id: run, release_id: next.release_id };
  const same = !!previous && previous.run_id === run && previous.release_id === next.release_id;
  const events: JourneyEvent[] = same ? [] : [{ ...base, kind: "tour_started" }];
  const before = new Set(same ? previous.completed_stop_ids : []);
  for (const id of next.completed_stop_ids) {
    if (!before.has(id)) events.push({ ...base, kind: "stop_completed", poi_id: id });
  }
  if (next.status === "completed" && !(same && previous.status === "completed")) {
    events.push({ ...base, kind: "tour_completed" });
  }
  return events;
}

export function playbackErrorEvent(progress: TourProgress | null, poiId: string): JourneyEvent[] {
  if (!progress?.run_id || progress.status !== "in_progress") return [];
  return [{ run_id: progress.run_id, release_id: progress.release_id, kind: "playback_error", poi_id: poiId }];
}

export function parseJourneyQueue(value: unknown): JourneyEvent[] {
  try {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(data)) return [];
    return data.filter((item): item is JourneyEvent => !!item && typeof item === "object" &&
      typeof item.run_id === "string" && RUN_ID.test(item.run_id) &&
      typeof item.release_id === "string" && item.release_id.length > 0 && item.release_id.length <= 32 &&
      KINDS.has(item.kind) && (item.poi_id === undefined ||
        (typeof item.poi_id === "string" && item.poi_id.length <= 32)))
      .map(({ run_id, release_id, kind, poi_id }) => ({ run_id, release_id, kind, ...(poi_id ? { poi_id } : {}) }))
      .slice(-JOURNEY_QUEUE_LIMIT);
  } catch { return []; }
}

export function enqueueJourneys(queue: JourneyEvent[], events: JourneyEvent[]): JourneyEvent[] {
  const seen = new Set(queue.map(journeyKey));
  const next = [...queue];
  for (const event of events) {
    const key = journeyKey(event);
    if (!seen.has(key)) { seen.add(key); next.push(event); }
  }
  return next.slice(-JOURNEY_QUEUE_LIMIT);
}

// Network failures, timeouts, throttling and server errors are retried later;
// validation answers are final, and the server is idempotent per logical step.
export function journeyResult(status: number | null): JourneySendResult {
  if (status === null || status === 408 || status === 429 || status >= 500) return "retry";
  return status >= 200 && status < 300 ? "sent" : "drop";
}

export interface JourneyStorage {
  load(): Promise<unknown> | unknown;
  save(queue: JourneyEvent[]): Promise<void> | void;
}

// Persists events before sending and sends them in order, one flush at a time,
// so a start always reaches the server before the stops of the same run.
export function createJourneyOutbox(storage: JourneyStorage, send: (event: JourneyEvent) => Promise<JourneySendResult>) {
  let memory: JourneyEvent[] = [];
  let unsaved = false;
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(operation: () => Promise<T>) => {
    const pending = chain.then(operation, operation);
    chain = pending.catch(() => {});
    return pending;
  };
  const read = async () => {
    // A quota error can leave storage readable but stale, even after a send.
    if (unsaved) return memory;
    try { memory = parseJourneyQueue(await storage.load()); } catch { /* Keep the in-memory queue. */ }
    return memory;
  };
  const write = async (queue: JourneyEvent[]) => {
    memory = queue;
    try { await storage.save(queue); unsaved = false; } catch { unsaved = true; }
  };
  const flush = () => serial(async () => {
    let queue = await read();
    if (unsaved) await write(queue);
    while (queue.length) {
      let result: JourneySendResult;
      try { result = await send(queue[0]); } catch { result = "retry"; }
      if (result === "retry") break;
      queue = queue.slice(1);
      await write(queue);
    }
    return queue.length;
  });
  return {
    add(events: JourneyEvent[]) {
      if (!events.length) return Promise.resolve(memory.length);
      return serial(async () => write(enqueueJourneys(await read(), events))).then(flush);
    },
    flush,
  };
}
