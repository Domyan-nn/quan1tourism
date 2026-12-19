import test from "node:test";
import assert from "node:assert/strict";
import {
  createOfflineTourPackage, formatBytes, offlineImageSources, offlineTourStatus, offlineTourSummary, orphanedImages,
  parseOfflineTourPackage,
} from "../../packages/contracts/src/offline-tours.ts";

const poi = (id, extra = {}) => ({ id, name: `Điểm ${id}`, address: "Quận 1", translations: { vi: { title: id, text: "Câu chuyện", tts_ready: true } }, image_id: null, source: null, ...extra });
const tour = {
  id: "walk", release_id: "r1", revision: 1, name: "Dạo bước", description: "", duration_minutes: 30,
  stop_count: 3, created_at: "2026-11-09T00:00:00Z",
  stops: [
    { position: 0, poi_release_id: "a1", poi: poi("a", { image_id: "img-1" }) },
    { position: 1, poi_release_id: "b1", poi: poi("b", { source: { image_url: "https://upload.wikimedia.org/b.jpg" } }) },
    { position: 2, poi_release_id: "c1", poi: poi("c", { image_id: "img-1", source: { image_url: "javascript:alert(1)" } }) },
  ],
};
const languages = [{ code: "vi", speech_locale: "vi-VN", name: "Vietnamese", native_name: "Tiếng Việt", enabled: true, required: true, sort_order: 0, direction: "ltr" }];

test("images: uploaded media first, safe external sources only, no duplicates", () => {
  assert.deepEqual(offlineImageSources(tour, id => `/api/v1/media/${id}`),
    ["/api/v1/media/img-1", "https://upload.wikimedia.org/b.jpg"]);
});

test("packages round-trip, report size and are rejected when tampered or for another tour", () => {
  const saved = createOfflineTourPackage(tour, languages, ["/api/v1/media/img-1"], 2048, 1, 10);
  assert.ok(saved.bytes > 2048);
  assert.deepEqual(parseOfflineTourPackage(JSON.stringify(saved), "walk"), saved);
  assert.equal(parseOfflineTourPackage(JSON.stringify(saved), "other"), null);
  assert.equal(parseOfflineTourPackage({ ...saved, version: 2 }), null);
  assert.equal(parseOfflineTourPackage({ ...saved, tour: { ...tour, stops: [] } }), null);
  assert.equal(parseOfflineTourPackage({ ...saved, languages: [{ code: 1 }] }), null);
  assert.equal(parseOfflineTourPackage({ ...saved, files: { x: "../../escape" } }), null);
  assert.ok(parseOfflineTourPackage({ ...saved, files: { x: "a".repeat(32) } }));
  assert.equal(parseOfflineTourPackage("{not json"), null);
});

test("status distinguishes a current copy from an older release and lists offline", () => {
  const saved = createOfflineTourPackage(tour, languages, [], 0, 0, 10);
  assert.equal(offlineTourStatus(null, tour), "none");
  assert.equal(offlineTourStatus(saved, tour), "current");
  assert.equal(offlineTourStatus(saved, { release_id: "r2" }), "outdated");
  assert.equal(offlineTourStatus(saved, null), "current");
  const summary = offlineTourSummary(saved);
  assert.equal(summary.stop_count, 3);
  assert.equal("stops" in summary, false);
});

test("removing a tour only deletes images no other saved tour uses", () => {
  const one = createOfflineTourPackage(tour, languages, ["shared", "only-one"], 0, 0);
  const two = createOfflineTourPackage({ ...tour, id: "other" }, languages, ["shared"], 0, 0);
  assert.deepEqual(orphanedImages(one, [two]), ["only-one"]);
  assert.deepEqual(orphanedImages(one, []), ["shared", "only-one"]);
});

test("sizes are readable in both interface languages", () => {
  assert.equal(formatBytes(500, "en"), "1 KB");
  assert.equal(formatBytes(2.5 * 1024 * 1024, "en"), "2.5 MB");
  assert.equal(formatBytes(2.5 * 1024 * 1024, "vi"), "2,5 MB");
});
