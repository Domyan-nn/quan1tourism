import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import { mockSpeech } from "./speech";

const origin = "http://127.0.0.1:5184";
const headers = { "X-Requested-With": "Quan1Admin" };

async function signIn(request: APIRequestContext, role = "admin") {
  const response = await request.post(`${origin}/api/v1/admin/auth/login`, {
    headers, data: { email: `${role}@quan1.local`, password: "Quan1Demo!2026" },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

async function places(request: APIRequestContext) {
  await signIn(request);
  const categories = await (await request.get(`${origin}/api/v1/admin/categories`)).json();
  const suffix = randomUUID().slice(0, 8);
  const result = [];
  for (const [index, title] of ["Điểm đầu", "Điểm tiếp theo"].entries()) {
    const name = `${title} ${suffix}`;
    const response = await request.post(`${origin}/api/v1/admin/pois`, {
      headers, data: {
        name, category_id: categories[0].id, status: "published", address: `Địa chỉ ${index + 1}`,
        latitude: 10.77 + index * .001, longitude: 106.7 + index * .001,
        translations: {
          vi: { title: name, text: `Câu chuyện đã kiểm tra tại ${name}. Đây là nội dung thử nghiệm.` },
          en: { title: `Tour stop ${index + 1} ${suffix}`, text: `Reviewed story for stop ${index + 1}. Synthetic test content.` },
        },
      },
    });
    expect(response.status(), await response.text()).toBe(201);
    result.push(await response.json());
  }
  return result;
}

async function publishedTour(request: APIRequestContext) {
  const stops = await places(request);
  const response = await request.post(`${origin}/api/v1/admin/tours`, { headers, data: {
    name: `Tuyến thử ${randomUUID().slice(0, 8)}`, description: "Tuyến tổng hợp dùng riêng cho kiểm thử.",
    duration_minutes: 45, stops: stops.map(poi => poi.id),
  } });
  expect(response.status(), await response.text()).toBe(201);
  const draft = await response.json();
  const publication = await request.post(`${origin}/api/v1/admin/tours/${draft.id}/publish`, {
    headers, data: { revision: draft.revision, confirmed_review: true },
  });
  expect(publication.ok(), await publication.text()).toBe(true);
  return { tour: await publication.json(), stops };
}

test("admin authors ordered tour; visitor starts, reloads, changes language and completes", async ({ page }, info) => {
  await mockSpeech(page);
  const stops = await places(page.request);
  const name = `Tuyến đi bộ ${randomUUID().slice(0, 8)}`;
  await page.goto("http://127.0.0.1:5183/admin/#tours");
  await page.getByRole("button", { name: "Thêm tuyến tham quan", exact: true }).click();
  await page.getByLabel("Tên tuyến tham quan", { exact: true }).fill(name);
  await page.getByLabel("Giới thiệu tuyến", { exact: true }).fill("Khám phá hai câu chuyện trong một tuyến.");
  for (const poi of stops) {
    await page.getByRole("combobox", { name: "Địa điểm đã công bố", exact: true }).selectOption(poi.id);
    await page.getByRole("button", { name: "Thêm điểm dừng", exact: true }).click();
  }
  await page.getByRole("button", { name: `Đưa lên: ${stops[1].name}`, exact: true }).click();
  await page.getByRole("button", { name: "Lưu bản nháp tuyến", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Đã lưu bản nháp tuyến tham quan.");
  await page.getByRole("checkbox", { name: /Tôi đã kiểm tra tuyến/ }).check();
  await page.getByRole("button", { name: "Công bố tuyến", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Đã công bố");
  await page.screenshot({ path: `.runtime/screenshots/tour-admin-${info.project.name}.png`, fullPage: true });
  const adminA11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(adminA11y.violations).toEqual([]);
  await page.request.post(`${origin}/api/v1/auth/logout`, { headers });
  await page.goto(`${origin}/?section=tours`);
  await page.locator(".tour-card").filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("button", { name: "Xem tuyến", exact: true }).click();
  await page.getByRole("button", { name: "Bắt đầu tham quan", exact: true }).click();
  await expect(page.locator(".tour-stop h2")).toHaveText(stops[1].name);
  await page.getByRole("button", { name: "Nghe thuyết minh", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__speech.calls.length)).toBe(1);
  await page.getByRole("button", { name: "Hoàn thành điểm này", exact: true }).click();
  await expect(page.locator(".tour-stop h2")).toHaveText(stops[0].name);
  await page.reload();
  await expect(page.locator(".tour-stop h2")).toHaveText(stops[0].name);
  await expect(page.locator(".tour-stop-nav")).toContainText("1/2 điểm đã hoàn thành");
  await page.getByRole("button", { name: "Ngôn ngữ giao diện", exact: true }).click();
  await page.getByLabel("Narration language", { exact: true }).selectOption("en");
  await expect(page.locator(".tour-stop .narration")).toContainText("Reviewed story for stop 1");
  await page.screenshot({ path: `.runtime/screenshots/tour-visitor-${info.project.name}.png`, fullPage: true });
  const visitorA11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(visitorA11y.violations).toEqual([]);
  await page.getByRole("button", { name: "Complete this stop", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You have completed this tour!", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "You have completed this tour!", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restart tour", exact: true }).click();
  await expect(page.locator(".tour-stop-nav")).toContainText("0/2 stops completed");
});

test("drafts preserve pinned tour; new release resets progress; withdrawing a stop hides the route", async ({ page }) => {
  const { tour, stops } = await publishedTour(page.request);
  await page.request.post(`${origin}/api/v1/auth/logout`, { headers });
  await page.goto(`${origin}/?tour=${tour.id}`);
  await page.getByRole("button", { name: "Bắt đầu tham quan", exact: true }).click();
  await page.getByRole("button", { name: "Hoàn thành điểm này", exact: true }).click();
  await signIn(page.request);
  const save = await page.request.put(`${origin}/api/v1/admin/tours/${tour.id}`, { headers, data: {
    ...Object.fromEntries(["name", "description", "duration_minutes", "stops", "revision"].map(key => [key, tour[key]])),
    name: tour.name + " bản mới",
  } });
  expect(save.ok(), await save.text()).toBe(true);
  const draft = await save.json();
  await page.reload();
  await expect(page.locator("#tour-title")).toHaveText(tour.name);
  await expect(page.locator(".tour-stop-nav")).toContainText("1/2 điểm đã hoàn thành");
  const release = await page.request.post(`${origin}/api/v1/admin/tours/${tour.id}/publish`, {
    headers, data: { revision: draft.revision, confirmed_review: true },
  });
  expect(release.ok(), await release.text()).toBe(true);
  await page.reload();
  await expect(page.locator("#tour-title")).toHaveText(draft.name);
  await expect(page.getByRole("status")).toContainText("Tiến độ cũ không khớp");
  await expect(page.getByRole("button", { name: "Bắt đầu tham quan", exact: true })).toBeVisible();
  const hidden = await page.request.post(`${origin}/api/v1/admin/pois/${stops[0].id}/actions`, {
    headers, data: { action: "archive", revision: stops[0].revision },
  });
  expect(hidden.ok(), await hidden.text()).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tuyến tham quan không còn công khai", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tất cả tuyến", exact: true }).click();
  await expect(page.getByRole("heading", { name: draft.name, exact: true })).toHaveCount(0);
});

test("storage failure keeps in-session progress and editor role cannot modify routes", async ({ page }) => {
  const { tour } = await publishedTour(page.request);
  await page.request.post(`${origin}/api/v1/auth/logout`, { headers });
  await page.goto(`${origin}/?tour=${tour.id}`);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("quan1.tour-progress.")) throw new DOMException("Quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "Bắt đầu tham quan", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("chưa lưu được tiến độ");
  await page.getByRole("button", { name: "Hoàn thành điểm này", exact: true }).click();
  await expect(page.locator(".tour-stop-nav")).toContainText("1/2 điểm đã hoàn thành");
  await signIn(page.request, "editor");
  await page.goto("http://127.0.0.1:5183/admin/#tours");
  await expect(page.getByText("Bạn có thể xem tuyến tham quan.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm tuyến tham quan", exact: true })).toHaveCount(0);
});

test("blocked browser storage still allows reading and in-session tour progress", async ({ page }) => {
  const { tour } = await publishedTour(page.request);
  await page.request.post(`${origin}/api/v1/auth/logout`, { headers });
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("Blocked", "SecurityError"); },
  }));
  await page.goto(`${origin}/?tour=${tour.id}`);
  await page.getByRole("button", { name: "Bắt đầu tham quan", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("chưa lưu được tiến độ");
  await page.getByRole("button", { name: "Hoàn thành điểm này", exact: true }).click();
  await expect(page.locator(".tour-stop-nav")).toContainText("1/2 điểm đã hoàn thành");
  await page.getByRole("button", { name: "Ngôn ngữ giao diện", exact: true }).click();
  await page.getByRole("button", { name: "Complete this stop", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You have completed this tour!", exact: true })).toBeVisible();
});

test("browser Back restores tour list scroll after asynchronous reload", async ({ page }) => {
  const { tour } = await publishedTour(page.request);
  const summary = await (await page.request.get(`${origin}/api/v1/tours/${tour.id}`)).json();
  const items = Array.from({ length: 12 }, (_, index) => ({
    ...summary, id: index === 11 ? tour.id : `scroll-tour-${index}`, name: `Hành trình ${index + 1}`,
  }));
  await page.route("**/api/v1/tours", async route => {
    await new Promise(resolve => setTimeout(resolve, 200));
    await route.fulfill({ json: { items } });
  });
  await page.goto(`${origin}/?section=tours`);
  await page.locator(".tour-card").last().scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(0);
  await page.locator(".tour-card").last().getByRole("button", { name: "Xem tuyến", exact: true }).click();
  await expect(page.getByRole("button", { name: "Bắt đầu tham quan", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator(".tour-card")).toHaveCount(12);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(scroll, 0);
});
