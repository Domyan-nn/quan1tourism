import test from "node:test";
import assert from "node:assert/strict";
import {
  completeTourStop, createRunId, createTourProgress, parseTourProgress, selectTourStop,
} from "../../packages/contracts/src/tour-progress.ts";
import {
  JOURNEY_QUEUE_LIMIT, createJourneyOutbox, enqueueJourneys, journeyEvents, journeyResult, parseJourneyQueue,
  playbackErrorEvent,
} from "../../packages/contracts/src/journeys.ts";

const tour = { id: "walking", release_id: "release-one", stops: ["a", "b"].map(id => ({ poi: { id } })) };
const run = "0123456789abcdef0123456789abcdef";

test("run ids come from caller randomness and survive storage; legacy progress stays untracked", () => {
  assert.equal(createRunId(Uint8Array.from({ length: 16 }, (_, i) => i * 17)), "00112233445566778899aabbccddeeff");
  assert.throws(() => createRunId(new Uint8Array(8)));
  const progress = createTourProgress(tour, 1, run);
  assert.equal(parseTourProgress(JSON.stringify(progress), tour).run_id, run);
  assert.equal(selectTourStop(tour, progress, 1, 2).run_id, run);
  assert.equal(completeTourStop(tour, progress, 3).run_id, run);
  const legacy = createTourProgress(tour, 1);
  assert.equal("run_id" in legacy, false);
  assert.equal("run_id" in parseTourProgress({ ...legacy, run_id: "not-hex" }, tour), false);
  assert.deepEqual(journeyEvents(null, legacy), []);
});

test("events follow explicit actions once each, in server-valid order", () => {
  const started = createTourProgress(tour, 1, run);
  assert.deepEqual(journeyEvents(null, started).map(e => e.kind), ["tour_started"]);
  const first = completeTourStop(tour, started, 2);
  assert.deepEqual(journeyEvents(started, first), [{ run_id: run, release_id: "release-one", kind: "stop_completed", poi_id: "a" }]);
  // Moving between stops or re-saving the same progress records nothing.
  assert.deepEqual(journeyEvents(first, selectTourStop(tour, first, 0, 3)), []);
  assert.deepEqual(journeyEvents(first, first), []);
  const done = completeTourStop(tour, first, 4);
  assert.deepEqual(journeyEvents(first, done).map(e => [e.kind, e.poi_id]), [["stop_completed", "b"], ["tour_completed", undefined]]);
  assert.deepEqual(journeyEvents(done, done), []);
  // A restart is a new run and starts again.
  const restart = createTourProgress(tour, 5, "f".repeat(32));
  assert.deepEqual(journeyEvents(done, restart).map(e => [e.kind, e.run_id]), [["tour_started", "f".repeat(32)]]);
  assert.deepEqual(playbackErrorEvent(first, "b").map(e => e.kind), ["playback_error"]);
  assert.deepEqual(playbackErrorEvent(done, "b"), []);
});

test("queue parsing drops tampered entries, deduplicates and is bounded", () => {
  const valid = { run_id: run, release_id: "r", kind: "stop_completed", poi_id: "a" };
  assert.deepEqual(parseJourneyQueue(JSON.stringify([valid, { ...valid, kind: "deleted_everything" },
    { ...valid, run_id: "x" }, { ...valid, extra: "ignored" }, null])), [valid, valid]);
  assert.deepEqual(parseJourneyQueue("{broken"), []);
  assert.equal(enqueueJourneys([valid], [valid, { ...valid, poi_id: "b" }]).length, 2);
  const many = Array.from({ length: JOURNEY_QUEUE_LIMIT + 5 }, (_, i) => ({ ...valid, poi_id: String(i) }));
  const bounded = enqueueJourneys([], many);
  assert.equal(bounded.length, JOURNEY_QUEUE_LIMIT);
  assert.equal(bounded[0].poi_id, "5");
});

test("results: retry offline, throttled and server errors; drop final validation answers", () => {
  assert.equal(journeyResult(null), "retry");
  for (const status of [408, 429, 500, 503]) assert.equal(journeyResult(status), "retry");
  for (const status of [200, 204]) assert.equal(journeyResult(status), "sent");
  for (const status of [400, 403, 404, 409, 422]) assert.equal(journeyResult(status), "drop");
});

test("outbox persists before sending, keeps order across a lost connection and replays later", async () => {
  let stored = null;
  const storage = { load: () => stored, save: queue => { stored = JSON.stringify(queue); } };
  const sent = [];
  let online = false;
  const outbox = createJourneyOutbox(storage, async event => {
    if (!online) return "retry";
    sent.push(event.kind);
    return event.kind === "playback_error" ? "drop" : "sent";
  });
  const progress = createTourProgress(tour, 1, run);
  await outbox.add(journeyEvents(null, progress));
  await outbox.add(journeyEvents(progress, completeTourStop(tour, progress, 2)));
  await outbox.add(playbackErrorEvent(progress, "a"));
  assert.deepEqual(parseJourneyQueue(stored).map(e => e.kind), ["tour_started", "stop_completed", "playback_error"]);
  assert.deepEqual(sent, []);
  online = true;
  await Promise.all([outbox.flush(), outbox.flush()]);
  assert.deepEqual(sent, ["tour_started", "stop_completed", "playback_error"]);
  assert.deepEqual(parseJourneyQueue(stored), []);
});

test("outbox still sends when storage is unavailable", async () => {
  const sent = [];
  const outbox = createJourneyOutbox({
    load: () => { throw new Error("blocked"); }, save: () => { throw new Error("blocked"); },
  }, async event => { sent.push(event.kind); return "sent"; });
  await outbox.add(journeyEvents(null, createTourProgress(tour, 1, run)));
  assert.deepEqual(sent, ["tour_started"]);
});

test("readable stale storage cannot erase unsaved events or replay sent ones", async () => {
  let stored = [];
  let full = true, online = false;
  const sent = [];
  const outbox = createJourneyOutbox({
    load: () => stored,
    save(queue) { if (full) throw new Error("QuotaExceededError"); stored = queue; },
  }, async event => {
    if (!online) return "retry";
    sent.push(event.kind);
    return "sent";
  });
  const progress = createTourProgress(tour, 1, run);
  assert.equal(await outbox.add(journeyEvents(null, progress)), 1);
  full = false;
  assert.equal(await outbox.flush(), 1);
  assert.equal(stored.length, 1);
  full = true;
  online = true;
  assert.equal(await outbox.add(playbackErrorEvent(progress, "a")), 0);
  await outbox.flush();
  full = false;
  await outbox.flush();
  assert.deepEqual(stored, []);
  assert.deepEqual(sent, ["tour_started", "playback_error"]);
});
