import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountError } from "./account";
import { accountFor } from "./app";
import { ACCOUNT_SCRIPTS, accountRequest, mockAccount, mockCalls, pickScript, resetMock } from "./mock";
import { usageReader } from "./reader";
import { utcDay } from "./report";

const NOW = new Date("2026-12-14T12:00:00Z");

const report = () => usageReader({ account: () => mockAccount(() => NOW), lowLine: 2, now: () => NOW }).report();

async function codeOf(run: () => Promise<unknown>) {
  const error = await run().then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AccountError);
  return (error as AccountError).code;
}

beforeEach(resetMock);
afterEach(() => vi.restoreAllMocks());

describe("the mock account (docs/E2E_TESTS.md §8.4)", () => {
  it("is S47 by default: the sums the scenarios assert", async () => {
    const { key, balance, activity } = await report();
    expect(key).toMatchObject({
      status: "ok",
      data: {
        label: "sk-or-v1-moc...key",
        spend: { today: 0.42, week: 3.1, month: 9.87, total: 41.5 },
        limit: null,
        freeRequests: { used: 12, limit: 1000 },
        expiresAt: null,
      },
    });
    expect(balance).toMatchObject({
      status: "ok",
      data: { bought: 50, used: 37.66, remaining: 12.34, runwayDays: 24 },
    });
    if (activity.status !== "ok") throw new Error("The activity was not read");
    expect(activity.data.models).toEqual([
      { model: "mock/alpha", usd: 2.1, requests: 70, promptTokens: 70000, completionTokens: 14000 },
      { model: "mock/video", usd: 1.4, requests: 2, promptTokens: 0, completionTokens: 0 },
      { model: "mock/beta", usd: 0.5, requests: 10, promptTokens: 10000, completionTokens: 2000 },
    ]);
    expect(activity.data.total).toEqual({ usd: 4, requests: 82, promptTokens: 80000, completionTokens: 16000 });
    const usdOn = (daysAgo: number) => activity.data.days.find((d) => d.date === utcDay(NOW, daysAgo))?.usd;
    expect([1, 2, 5, 10, 20, 30].map(usdOn)).toEqual([0.3, 1, 1, 0.25, 0.25, 0]);
  });

  it.each([
    ["low-balance", 1.5, "low", 3],
    ["negative-balance", -0.25, "empty", null],
  ] as const)("%s leaves %s", async (script, remaining, level, runwayDays) => {
    pickScript(script);
    expect((await report()).balance).toMatchObject({ status: "ok", data: { remaining, level, runwayDays } });
  });

  it("has no management key, and makes no management call, on that script", async () => {
    pickScript("no-management-key");
    const { key, balance, activity } = await report();
    expect([key.status, balance.status, activity.status]).toEqual(["ok", "setup", "setup"]);
    expect(mockCalls()).toEqual({ key: 1, credits: 0, activity: 0 });
  });

  it("fails as scripted, and counts a failed call", async () => {
    pickScript("management-forbidden");
    expect(await codeOf(() => mockAccount().credits())).toBe("no_permission");
    expect(await codeOf(() => mockAccount().activity())).toBe("no_permission");
    pickScript("key-rejected");
    expect(await codeOf(() => mockAccount().key())).toBe("key_rejected");
    pickScript("rate-limited");
    expect(await codeOf(() => mockAccount().activity())).toBe("rate_limited");
    pickScript("unreachable");
    for (const call of ["key", "credits", "activity"] as const) {
      expect(await codeOf(() => mockAccount()[call]())).toBe("unreachable");
    }
    expect(mockCalls()).toEqual({ key: 2, credits: 2, activity: 3 });
  });

  it("has a limit and an expiry on key-limit, and no rows on quiet", async () => {
    pickScript("key-limit");
    expect(await mockAccount().key()).toMatchObject({
      limit: 20,
      limitRemaining: 10.13,
      limitReset: "monthly",
      expiresAt: "2027-06-30T00:00:00.000Z",
    });
    pickScript("quiet");
    expect(await mockAccount().activity()).toEqual([]);
  });

  it("goes back to the default script and no calls on a reset", async () => {
    pickScript("unreachable");
    await mockAccount()
      .key()
      .catch(() => null);
    resetMock();
    expect(mockCalls()).toEqual({ key: 0, credits: 0, activity: 0 });
    expect((await report()).key.status).toBe("ok");
  });

  it("accepts the ten script names and nothing else", () => {
    expect(ACCOUNT_SCRIPTS).toHaveLength(10);
    for (const script of ACCOUNT_SCRIPTS) expect(accountRequest.safeParse({ script }).success).toBe(true);
    expect(accountRequest.safeParse({ script: "nonsense" }).success).toBe(false);
    expect(accountRequest.safeParse(null).success).toBe(false);
  });
});

describe("which account is behind the page", () => {
  const keys = { openRouterApiKey: "sk-or-v1-app", openRouterManagerKey: "sk-or-v1-manager" };

  it("never fetches with MOCK_LLM=1", async () => {
    const globalFetch = vi.spyOn(globalThis, "fetch");
    const injected = vi.fn();
    const account = accountFor({ mockLlm: true, ...keys }, injected);
    for (const script of ACCOUNT_SCRIPTS) {
      pickScript(script);
      await usageReader({ account, lowLine: 2 }).report({ refresh: true });
    }
    expect(globalFetch).not.toHaveBeenCalled();
    expect(injected).not.toHaveBeenCalled();
  });

  it("is the real account otherwise, with a management key only when one is set", async () => {
    const fetch = vi.fn(async () => Response.json({ data: { total_credits: 5, total_usage: 1 } }));
    const account = accountFor({ mockLlm: false, ...keys }, fetch);
    expect(account().hasManagementKey).toBe(true);
    expect(await account().credits()).toEqual({ bought: 5, used: 1 });
    expect(fetch).toHaveBeenCalledOnce();
    expect(accountFor({ mockLlm: false, ...keys, openRouterManagerKey: "" }, fetch)().hasManagementKey).toBe(false);
  });
});
