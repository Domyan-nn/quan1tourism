import test from "node:test";
import assert from "node:assert/strict";
import {
  createTourProgress, parseTourProgress, completeTourStop, selectTourStop, tourProgressKey,
} from "../../packages/contracts/src/tour-progress.ts";

const tour = { id: "walking", release_id: "release-one", stops: ["a", "b", "c"].map(id => ({ poi: { id } })) };

test("a visitor can start, resume after serialization and finish every stop without an account", () => {
  let progress = createTourProgress(tour, 10);
  assert.equal(progress.current_index, 0);
  assert.equal(progress.status, "in_progress");
  progress = completeTourStop(tour, progress, 20);
  assert.deepEqual(progress.completed_stop_ids, ["a"]);
  assert.equal(progress.current_index, 1);
  progress = parseTourProgress(JSON.stringify(progress), tour);
  assert.ok(progress);
  progress = completeTourStop(tour, progress, 30);
  progress = completeTourStop(tour, progress, 40);
  assert.deepEqual(progress.completed_stop_ids, ["a", "b", "c"]);
  assert.equal(progress.status, "completed");
  assert.deepEqual(completeTourStop(tour, progress, 50), progress);
  assert.deepEqual(parseTourProgress(JSON.stringify(progress), tour), progress);
});

test("visiting stops out of order and revisiting completed content cannot duplicate completion", () => {
  const original = createTourProgress(tour, 1);
  let progress = selectTourStop(tour, original, 2, 2);
  progress = completeTourStop(tour, progress, 3);
  assert.equal(progress.current_index, 0);
  assert.deepEqual(progress.completed_stop_ids, ["c"]);
  progress = selectTourStop(tour, progress, 2, 4);
  progress = completeTourStop(tour, progress, 5);
  assert.deepEqual(progress.completed_stop_ids, ["c"]);
  assert.equal(progress.current_index, 0);
  assert.deepEqual(original.completed_stop_ids, []);
  assert.equal(original.current_index, 0);
});

test("republishing a tour never carries progress from the previous release", () => {
  const progress = completeTourStop(tour, createTourProgress(tour, 1), 2);
  const updated = { ...tour, release_id: "release-two" };
  assert.equal(parseTourProgress(progress, updated), null);
  assert.deepEqual(selectTourStop(updated, progress, 1, 3).completed_stop_ids, []);
  assert.equal(parseTourProgress(progress, { ...tour, id: "another-tour" }), null);
  assert.notEqual(tourProgressKey(tour.id), tourProgressKey("another-tour"));
});

test("corrupt or forged device progress is rejected rather than manufacturing a completed tour", () => {
  const valid = createTourProgress(tour, 1);
  const invalid = [null, "{", [], true, {}, { ...valid, version: 2 },
    { ...valid, current_index: -1 }, { ...valid, current_index: 3 }, { ...valid, current_index: 1.1 },
    { ...valid, updated_at: Infinity }, { ...valid, updated_at: -1 },
    { ...valid, completed_stop_ids: ["missing"] }, { ...valid, completed_stop_ids: ["a", "a"] },
    { ...valid, completed_stop_ids: [1] }, { ...valid, status: "completed" },
    { ...valid, completed_stop_ids: ["a", "b", "c"] }, { ...valid, status: "unknown" }];
  for (const value of invalid) assert.equal(parseTourProgress(value, tour), null);
  assert.equal(parseTourProgress(valid, { ...tour, stops: [] }), null);
  assert.deepEqual(selectTourStop(tour, valid, NaN), valid);
  assert.deepEqual(selectTourStop(tour, valid, 9), valid);
});
