import { expect, test, type Page } from "@playwright/test";
import { resetDb } from "./helpers";
import { getModules, moduleById } from "./module-helpers";
import { MOCK_LABEL, day, dayBar, expectNumAttr, getCalls, pick, refresh } from "./usage-helpers";

test.beforeEach(resetDb);

const modelRow = (page: Page, model: string) => page.locator(`[data-testid="usage-model-row"][data-model="${model}"]`);

const sectionError = (page: Page, section: "usage-key" | "usage-balance" | "usage-activity") =>
  page.getByTestId(section).getByTestId("usage-error");

test("E2E-92 @stage25 the page", async ({ page, request }) => {
  expect(moduleById(await getModules(request), "usage").page).toBe("/usage");

  await page.goto("/");
  const link = page.getByTestId("usage-link");
  await expect(link).toHaveAttribute("data-module-id", "usage");
  await link.click();
  await expect(page).toHaveURL(/\/usage$/);
  await expect(page.locator("h1")).toHaveCount(1);

  const balance = page.getByTestId("usage-balance");
  await expect(balance).toHaveAttribute("data-status", "ok");
  await expectNumAttr(balance, "data-usd", 12.34);
  await expect(balance).toContainText("$12.34");
  await expectNumAttr(page.getByTestId("usage-balance-bought"), "data-usd", 50);
  await expectNumAttr(page.getByTestId("usage-balance-used"), "data-usd", 37.66);
  const runway = page.getByTestId("usage-runway");
  await expect(runway).toHaveAttribute("data-days", "24");
  await expect(runway).toContainText("24 days");
  await expect(page.getByTestId("usage-low-balance")).toHaveCount(0);
  await expect(page.getByTestId("usage-setup")).toHaveCount(0);

  await expect(page.getByTestId("usage-key")).toHaveAttribute("data-status", "ok");
  await expect(page.getByTestId("usage-key-label")).toContainText(MOCK_LABEL);
  const today = page.getByTestId("usage-spend-today");
  await expectNumAttr(today, "data-usd", 0.42);
  await expect(today).toContainText("$0.420");
  const week = page.getByTestId("usage-spend-week");
  await expectNumAttr(week, "data-usd", 3.1);
  await expect(week).toContainText("$3.10");
  await expectNumAttr(page.getByTestId("usage-spend-month"), "data-usd", 9.87);
  await expectNumAttr(page.getByTestId("usage-spend-total"), "data-usd", 41.5);
  await expect(page.getByTestId("usage-key-limit")).toContainText("No limit");
  const free = page.getByTestId("usage-free-requests");
  await expect(free).toHaveAttribute("data-used", "12");
  await expect(free).toHaveAttribute("data-limit", "1000");
  await expect(page.getByTestId("usage-key-expiry")).toHaveCount(0);

  const times = page.getByTestId("usage-read-at");
  await expect(times).toHaveCount(3);
  for (const raw of await times.evaluateAll((els) => els.map((el) => el.getAttribute("data-time")))) {
    const age = Date.now() - Date.parse(raw ?? "");
    expect(age).toBeGreaterThanOrEqual(-5_000);
    expect(age).toBeLessThan(120_000);
  }
});

test("E2E-93 @stage25 the 30 days", async ({ page, request }) => {
  await page.goto("/usage");
  await expect(page.getByTestId("usage-activity")).toHaveAttribute("data-status", "ok");

  const days = page.getByTestId("usage-day");
  await expect(days).toHaveCount(30);
  await expect(days.first()).toHaveAttribute("data-date", day(30));
  await expect(days.last()).toHaveAttribute("data-date", day(1));
  await expectNumAttr(days.last(), "data-usd", 0.3);
  await expectNumAttr(dayBar(page, 2), "data-usd", 1);

  const rows = page.getByTestId("usage-model-row");
  await expect(rows).toHaveCount(3);
  expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-model")))).toEqual([
    "mock/alpha",
    "mock/video",
    "mock/beta",
  ]);
  const alpha = modelRow(page, "mock/alpha");
  await expectNumAttr(alpha, "data-usd", 2.1);
  await expect(alpha).toHaveAttribute("data-requests", "70");
  await expect(alpha).toContainText("70,000");
  await expect(alpha).toContainText("14,000");
  await expectNumAttr(modelRow(page, "mock/video"), "data-usd", 1.4);
  await expect(modelRow(page, "mock/video")).toHaveAttribute("data-requests", "2");
  await expectNumAttr(modelRow(page, "mock/beta"), "data-usd", 0.5);
  await expect(modelRow(page, "mock/beta")).toHaveAttribute("data-requests", "10");
  const total = page.getByTestId("usage-activity-total");
  await expectNumAttr(total, "data-usd", 4);
  await expect(total).toContainText("$4.00");

  await pick(request, "quiet");
  await refresh(page);
  await expect(page.getByTestId("usage-activity-empty")).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId("usage-runway")).toHaveCount(0);
  await expectNumAttr(page.getByTestId("usage-balance"), "data-usd", 12.34);
});

test("E2E-94 @stage25 without a management key", async ({ page, request }) => {
  await pick(request, "no-management-key");
  await page.goto("/usage");

  const setup = page.getByTestId("usage-setup");
  await expect(setup).toBeVisible();
  await expect(setup).toContainText("OPENROUTER_MANAGER_KEY");
  await expect(setup).toContainText("openrouter.ai/settings/management-keys");
  await expect(page.getByTestId("usage-balance")).toHaveCount(0);
  await expect(page.getByTestId("usage-activity")).toHaveCount(0);
  await expect(page.getByTestId("usage-low-balance")).toHaveCount(0);
  await expectNumAttr(page.getByTestId("usage-spend-today"), "data-usd", 0.42);

  await pick(request, "default");
  await refresh(page);
  await expect(setup).toHaveCount(0);
  await expectNumAttr(page.getByTestId("usage-balance"), "data-usd", 12.34);
});

test("E2E-95 @stage25 a low balance, and the key's limit", async ({ page, request }) => {
  await pick(request, "low-balance");
  await page.goto("/usage");

  const warning = page.getByTestId("usage-low-balance");
  const balance = page.getByTestId("usage-balance");
  await expect(warning).toBeVisible();
  await expect(warning).toHaveAttribute("data-level", "low");
  await expectNumAttr(balance, "data-usd", 1.5);
  await expect(page.getByTestId("usage-runway")).toHaveAttribute("data-days", "3");

  await pick(request, "negative-balance");
  await refresh(page);
  await expect(warning).toHaveAttribute("data-level", "empty");
  await expectNumAttr(balance, "data-usd", -0.25);
  await expect(balance).toContainText("-$0.250");
  await expect(page.getByTestId("usage-runway")).toHaveCount(0);

  await pick(request, "key-limit");
  await refresh(page);
  await expect(warning).toHaveCount(0);
  const limit = page.getByTestId("usage-key-limit");
  await expectNumAttr(limit, "data-usd", 20);
  await expectNumAttr(limit, "data-remaining", 10.13);
  await expect(limit).toContainText("monthly");
  await expect(page.getByTestId("usage-key-expiry")).toContainText("2027");
});

test("E2E-96 @stage25 errors and Refresh", async ({ page, request }) => {
  await pick(request, "management-forbidden");
  const before = await getCalls(request);
  const plus = (n: number) => ({ key: before.key + n, credits: before.credits + n, activity: before.activity + n });

  await page.goto("/usage");
  await expect(page.getByTestId("usage-balance")).toHaveAttribute("data-status", "error");
  await expect(sectionError(page, "usage-balance")).toHaveAttribute("data-code", "no_permission");
  await expect(page.getByTestId("usage-activity")).toHaveAttribute("data-status", "error");
  await expect(sectionError(page, "usage-activity")).toHaveAttribute("data-code", "no_permission");
  await expectNumAttr(page.getByTestId("usage-spend-today"), "data-usd", 0.42);
  expect(await getCalls(request)).toEqual(plus(1));

  await page.reload();
  await expect(page.getByTestId("usage-key")).toHaveAttribute("data-status", "ok");
  expect(await getCalls(request)).toEqual(plus(1));

  await pick(request, "unreachable");
  await refresh(page);
  for (const section of ["usage-key", "usage-balance", "usage-activity"] as const) {
    await expect(sectionError(page, section)).toHaveAttribute("data-code", "unreachable");
  }
  expect(await getCalls(request)).toEqual(plus(2));
  await expect(page.getByTestId("usage-refresh")).toBeEnabled();

  const keyTime = page.getByTestId("usage-key").getByTestId("usage-read-at");
  const earlier = Date.parse((await keyTime.getAttribute("data-time")) ?? "");
  expect(Number.isNaN(earlier)).toBe(false);

  await pick(request, "default");
  await refresh(page);
  await expect(page.getByTestId("usage-error")).toHaveCount(0);
  await expectNumAttr(page.getByTestId("usage-balance"), "data-usd", 12.34);
  expect(Date.parse((await keyTime.getAttribute("data-time")) ?? "")).toBeGreaterThan(earlier);
});
