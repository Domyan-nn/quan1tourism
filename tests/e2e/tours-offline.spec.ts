// Runs after site-statistics.spec.ts on purpose: its visitor sessions would
// otherwise expire in the middle of that spec's exact presence counts.
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import type { APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";

const origin = "http://127.0.0.1:5184";
const headers = { "X-Requested-With": "Quan1Admin" };
// The offline shell and saved images are served by the service worker.
test.use({ serviceWorkers: "allow" });

function png(): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (data: Buffer) => {
    let c = 0xffffffff;
    for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(16, 0); header.writeUInt32BE(16, 4); header[8] = 8; header[9] = 2;
  const rows = Buffer.concat(Array.from({ length: 16 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(48, 0x55)])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

async function signIn(request: APIRequestContext) {
  const response = await request.post(`${origin}/api/v1/admin/auth/login`, {
    headers, data: { email: "admin@quan1.local", password: "Quan1Demo!2026" },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

async function tourWithImage(request: APIRequestContext) {
  await signIn(request);
  const categories = await (await request.get(`${origin}/api/v1/admin/categories`)).json();
  const suffix = randomUUID().slice(0, 8);
  const stops = [];
  for (const [index, title] of ["Bưu điện", "Nhà hát"].entries()) {
    const name = `${title} ngoại tuyến ${suffix}`;
    const data = {
      name, category_id: categories[0].id, address: `Địa chỉ ${index + 1}`,
      latitude: 10.78 + index * .001, longitude: 106.69 + index * .001,
      translations: {
        vi: { title: name, text: `Câu chuyện ngoại tuyến tại ${name}.` },
        en: { title: `Offline stop ${index + 1} ${suffix}`, text: `Offline story for stop ${index + 1}.` },
      },
    };
    const created = await request.post(`${origin}/api/v1/admin/pois`, { headers, data: { ...data, status: "published" } });
    expect(created.status(), await created.text()).toBe(201);
    let poi = await created.json();
    if (index === 0) {
      const upload = await request.post(`${origin}/api/v1/admin/pois/${poi.id}/upload?kind=image&revision=${poi.revision}`, {
        headers, multipart: { file: { name: "stop.png", mimeType: "image/png", buffer: png() } },
      });
      expect(upload.ok(), await upload.text()).toBe(true);
      poi = await upload.json();
      const republished = await request.put(`${origin}/api/v1/admin/pois/${poi.id}`, {
        headers, data: { ...data, status: "published", revision: poi.revision },
      });
      expect(republished.ok(), await republished.text()).toBe(true);
      poi = await republished.json();
      expect(poi.image_id).toBeTruthy();
    }
    stops.push(poi);
  }
  const draft = await request.post(`${origin}/api/v1/admin/tours`, { headers, data: {
    name: `Tuyến ngoại tuyến ${suffix}`, description: "Tuyến tổng hợp cho kiểm thử ngoại tuyến.",
    duration_minutes: 30, stops: stops.map(poi => poi.id),
  } });
  expect(draft.status(), await draft.text()).toBe(201);
  const body = await draft.json();
  const published = await request.post(`${origin}/api/v1/admin/tours/${body.id}/publish`, {
    headers, data: { revision: body.revision, confirmed_review: true },
  });
  expect(published.ok(), await published.text()).toBe(true);
  await request.post(`${origin}/api/v1/auth/logout`, { headers });
  return { tour: await published.json(), stops };
}

test("a saved tour opens offline after a restart and its actions reach the server on reconnect", async ({ page, context }, info) => {
  const { tour, stops } = await tourWithImage(page.request);
  await page.goto(`${origin}/?tour=${tour.id}`);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole("button", { name: "Tải để dùng ngoại tuyến", exact: true }).click();
  await expect(page.locator(".tour-offline")).toContainText("Đã tải tuyến để dùng khi không có mạng.");
  await expect(page.locator(".tour-offline")).toContainText(/Đã tải · \d/);

  await context.setOffline(true);
  // A "restart": a fresh tab with no in-memory state, opened without a network.
  await page.close();
  const offline = await context.newPage();
  await offline.goto(`${origin}/?section=tours`);
  await expect(offline.getByText("Không có mạng. Đang hiển thị các tuyến đã tải trên trình duyệt này.")).toBeVisible();
  await offline.locator(".tour-card").filter({ has: offline.getByRole("heading", { name: tour.name, exact: true }) })
    .getByRole("button", { name: "Xem tuyến", exact: true }).click();
  await expect(offline.locator("#tour-title")).toHaveText(tour.name);
  await expect(offline.getByText(/Không có mạng\. Đang dùng bản đã tải lúc/)).toBeVisible();
  await offline.getByRole("button", { name: "Bắt đầu tham quan", exact: true }).click();
  await expect(offline.locator(".tour-stop h2")).toHaveText(stops[0].name);
  await expect(offline.locator(".tour-stop .narration")).toContainText("Câu chuyện ngoại tuyến");
  // The uploaded image was saved and is served without a network.
  await expect.poll(() => offline.locator(".tour-stop-image").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(16);
  await offline.getByRole("button", { name: "Hoàn thành điểm này", exact: true }).click();
  await expect(offline.locator(".tour-stop-nav")).toContainText("1/2 điểm đã hoàn thành");
  const queued = await offline.evaluate(() => JSON.parse(localStorage.getItem("quan1.journey-queue") || "[]").map((e: { kind: string }) => e.kind));
  expect(queued).toEqual(["tour_started", "stop_completed"]);
  await offline.screenshot({ path: `.runtime/screenshots/tour-offline-${info.project.name}.png`, fullPage: true });
  const a11y = await new AxeBuilder({ page: offline }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(a11y.violations).toEqual([]);

  await context.setOffline(false);
  await expect.poll(() => offline.evaluate(() => localStorage.getItem("quan1.journey-queue"))).toBeNull();
  await signIn(offline.request);
  const stats = await (await offline.request.get(`${origin}/api/v1/admin/journeys`)).json();
  const row = stats.tours.find((item: { tour_id: string }) => item.tour_id === tour.id);
  expect(row).toMatchObject({ started: 1, completed: 0, stops_completed: 1 });
});

test("withdrawing a tour removes its saved copy the next time the visitor is online", async ({ page }) => {
  const { tour, stops } = await tourWithImage(page.request);
  await page.goto(`${origin}/?tour=${tour.id}`);
  await page.getByRole("button", { name: "Tải để dùng ngoại tuyến", exact: true }).click();
  await expect(page.locator(".tour-offline")).toContainText(/Đã tải · \d/);
  await signIn(page.request);
  const archived = await page.request.post(`${origin}/api/v1/admin/pois/${stops[1].id}/actions`, {
    headers, data: { action: "archive", revision: stops[1].revision },
  });
  expect(archived.ok(), await archived.text()).toBe(true);
  await page.request.post(`${origin}/api/v1/auth/logout`, { headers });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tuyến tham quan không còn công khai", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(async () =>
    (await (await caches.open("quan1-offline-tours-v1")).keys()).filter(r => r.url.includes("/offline-tours/")).length)).toBe(0);
});
