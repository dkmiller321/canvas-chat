import { expect, test } from "@playwright/test";
import { resetDb } from "./helpers";
import { getModules, moduleById } from "./module-helpers";
import {
  MOCK_LABEL,
  USD,
  day,
  failed,
  getCalls,
  getUsage,
  ok,
  pick,
  readAt,
  refreshUsage,
  type Section,
} from "./usage-helpers";

// Stage 24 has no page: these scenarios use the API only (docs/E2E_TESTS.md §8.1).
test.beforeEach(resetDb);

test("E2E-87 @stage24 the key's numbers", async ({ request }) => {
  const usage = moduleById(await getModules(request), "usage");
  expect(usage).toMatchObject({ switchable: true, enabled: true, tools: [], artifactKinds: [] });

  const first = await getUsage(request);
  expect(first.key.status).toBe("ok");
  expect(Number.isNaN(readAt(first.key))).toBe(false);
  const key = ok(first.key);
  expect(key.label).toBe(MOCK_LABEL);
  expect(key.spend.today).toBeCloseTo(0.42, USD);
  expect(key.spend.week).toBeCloseTo(3.1, USD);
  expect(key.spend.month).toBeCloseTo(9.87, USD);
  expect(key.spend.total).toBeCloseTo(41.5, USD);
  expect(key.limit).toBeNull();
  expect(key.freeRequests).toEqual({ used: 12, limit: 1000 });
  expect(key.expiresAt).toBeNull();

  await pick(request, "no-management-key");
  const alone = await getUsage(request);
  expect(alone.balance).toEqual({ status: "setup" });
  expect(alone.activity).toEqual({ status: "setup" });
  expect(ok(alone.key)).toEqual(key);

  await pick(request, "key-limit");
  const limited = ok((await getUsage(request)).key);
  expect(limited.limit?.usd).toBeCloseTo(20, USD);
  expect(limited.limit?.remaining).toBeCloseTo(10.13, USD);
  expect(limited.limit?.reset).toBe("monthly");
  expect(limited.expiresAt).toBe("2027-06-30T00:00:00.000Z");

  const unknown = await request.post("/api/test/usage/account", { data: { script: "nonsense" } });
  expect(unknown.status()).toBe(400);
});

test("E2E-88 @stage24 the balance and the 30 days", async ({ request }) => {
  const usage = await getUsage(request);

  const balance = ok(usage.balance);
  expect(balance.bought).toBeCloseTo(50, USD);
  expect(balance.used).toBeCloseTo(37.66, USD);
  expect(balance.remaining).toBeCloseTo(12.34, USD);
  expect(balance.level).toBe("ok");
  expect(balance.lowLine).toBeCloseTo(2, USD);
  expect(balance.runwayDays).toBe(24);

  const activity = ok(usage.activity);
  expect(activity.from).toBe(day(30));
  expect(activity.to).toBe(day(1));
  expect(activity.days.map((d) => d.date)).toEqual(Array.from({ length: 30 }, (_, i) => day(30 - i)));
  const usdOn = (n: number) => activity.days.find((d) => d.date === day(n))?.usd;
  expect(usdOn(1)).toBeCloseTo(0.3, USD);
  expect(usdOn(2)).toBeCloseTo(1, USD);
  expect(usdOn(5)).toBeCloseTo(1, USD);
  expect(usdOn(10)).toBeCloseTo(0.25, USD);
  expect(usdOn(20)).toBeCloseTo(0.25, USD);
  expect(usdOn(30)).toBe(0);
  expect(activity.days.reduce((sum, d) => sum + d.usd, 0)).toBeCloseTo(4, USD);

  expect(activity.models.map((m) => m.model)).toEqual(["mock/alpha", "mock/video", "mock/beta"]);
  const modelNamed = (name: string) => {
    const found = activity.models.find((m) => m.model === name);
    if (!found) throw new Error(`No ${name} in the activity`);
    return found;
  };
  const [alpha, video, beta] = [modelNamed("mock/alpha"), modelNamed("mock/video"), modelNamed("mock/beta")];
  expect(alpha.usd).toBeCloseTo(2.1, USD);
  expect(alpha).toMatchObject({ requests: 70, promptTokens: 70000, completionTokens: 14000 });
  expect(video.usd).toBeCloseTo(1.4, USD);
  expect(video).toMatchObject({ requests: 2, promptTokens: 0, completionTokens: 0 });
  expect(beta.usd).toBeCloseTo(0.5, USD);
  expect(beta).toMatchObject({ requests: 10, promptTokens: 10000, completionTokens: 2000 });
  expect(activity.total.usd).toBeCloseTo(4, USD);
  expect(activity.total).toMatchObject({ requests: 82, promptTokens: 80000, completionTokens: 16000 });

  await pick(request, "low-balance");
  const low = ok((await getUsage(request)).balance);
  expect(low.remaining).toBeCloseTo(1.5, USD);
  expect(low.level).toBe("low");
  expect(low.runwayDays).toBe(3);

  await pick(request, "negative-balance");
  const negative = ok((await getUsage(request)).balance);
  expect(negative.remaining).toBeCloseTo(-0.25, USD);
  expect(negative.level).toBe("empty");
  expect(negative.runwayDays).toBeNull();

  await pick(request, "quiet");
  const quiet = await getUsage(request);
  const none = ok(quiet.activity);
  expect(none.days).toHaveLength(30);
  expect(none.days.every((d) => d.usd === 0)).toBe(true);
  expect(none.models).toEqual([]);
  expect(none.total).toEqual({ usd: 0, requests: 0, promptTokens: 0, completionTokens: 0 });
  expect(ok(quiet.balance).remaining).toBeCloseTo(12.34, USD);
  expect(ok(quiet.balance).runwayDays).toBeNull();
});

test("E2E-89 @stage24 each section fails on its own", async ({ request }) => {
  const messages: string[] = [];
  const note = (section: Section<unknown>, code: Parameters<typeof failed>[1]) =>
    messages.push(failed(section, code).message);

  await pick(request, "management-forbidden");
  const forbidden = await getUsage(request);
  note(forbidden.balance, "no_permission");
  note(forbidden.activity, "no_permission");
  expect(forbidden.key.status).toBe("ok");

  await pick(request, "key-rejected");
  const rejected = await getUsage(request);
  note(rejected.key, "key_rejected");
  expect(ok(rejected.balance).remaining).toBeCloseTo(12.34, USD);
  expect(rejected.activity.status).toBe("ok");

  await pick(request, "rate-limited");
  const limited = await getUsage(request);
  note(limited.activity, "rate_limited");
  expect(ok(limited.balance).runwayDays).toBeNull();
  expect(limited.key.status).toBe("ok");

  await pick(request, "unreachable");
  const down = await getUsage(request);
  note(down.key, "unreachable");
  note(down.balance, "unreachable");
  note(down.activity, "unreachable");

  for (const message of messages) expect(message).not.toContain("sk-or-");
});

test("E2E-90 @stage24 the cache and refresh", async ({ request }) => {
  expect(await getCalls(request)).toEqual({ key: 0, credits: 0, activity: 0 });

  const first = await getUsage(request);
  expect(await getCalls(request)).toEqual({ key: 1, credits: 1, activity: 1 });

  const second = await getUsage(request);
  expect(await getCalls(request)).toEqual({ key: 1, credits: 1, activity: 1 });
  expect(second).toEqual(first);

  const fresh = await refreshUsage(request);
  expect(await getCalls(request)).toEqual({ key: 2, credits: 2, activity: 2 });
  for (const name of ["key", "balance", "activity"] as const) {
    expect(fresh[name].status, name).toBe("ok");
    expect(readAt(fresh[name]), name).toBeGreaterThan(readAt(first[name]));
  }

  await pick(request, "no-management-key");
  await getUsage(request);
  expect(await getCalls(request)).toEqual({ key: 3, credits: 2, activity: 2 });

  await pick(request, "unreachable");
  const down = await getUsage(request);
  expect(await getUsage(request)).toEqual(down);
  expect(await getCalls(request)).toEqual({ key: 4, credits: 3, activity: 3 });

  await resetDb({ request });
  expect(await getCalls(request)).toEqual({ key: 0, credits: 0, activity: 0 });
  expect(ok((await getUsage(request)).balance).remaining).toBeCloseTo(12.34, USD);
});

// Runs only with MODULES_OFF=1, against a server started with DISABLED_MODULES=evals,video,usage (§8.1).
test("E2E-91 @stage24 @modules-off Usage switched off", async ({ page, request }) => {
  expect(moduleById(await getModules(request), "usage").enabled).toBe(false);

  await page.goto("/");
  await expect(page.getByTestId("new-chat")).toBeVisible();
  await expect(page.getByTestId("usage-link")).toHaveCount(0);

  for (const path of ["/usage", "/api/usage", "/api/test/usage/calls"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.post("/api/usage/refresh")).status()).toBe(404);
  expect((await request.post("/api/test/usage/account", { data: { script: "default" } })).status()).toBe(404);
  expect((await request.post("/api/test/reset")).status()).toBe(200);
});
