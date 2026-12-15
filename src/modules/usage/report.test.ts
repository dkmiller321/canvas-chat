import { describe, expect, it } from "vitest";
import type { ActivityRow, KeyAnswer } from "./account";
import { activityData, balanceData, keyData, utcDay } from "./report";

const NOW = new Date("2026-12-14T15:30:00Z");

const row = (daysAgo: number, model: string, usd: number, extra: Partial<ActivityRow> = {}): ActivityRow => ({
  date: utcDay(NOW, daysAgo),
  model,
  usd,
  requests: 1,
  promptTokens: 100,
  completionTokens: 10,
  ...extra,
});

describe("utcDay", () => {
  it("counts back in UTC days, across a month and a year", () => {
    expect(utcDay(NOW, 0)).toBe("2026-12-14");
    expect(utcDay(NOW, 1)).toBe("2026-12-13");
    expect(utcDay(NOW, 30)).toBe("2026-11-14");
    expect(utcDay(new Date("2027-01-01T00:10:00Z"), 1)).toBe("2026-12-31");
    // Late evening in New York is already the next day in UTC.
    expect(utcDay(new Date("2026-12-14T23:30:00-05:00"), 0)).toBe("2026-12-15");
  });
});

describe("the 30 days (T4)", () => {
  it("has one entry for each completed day, oldest first, with empty days at zero", () => {
    const activity = activityData([row(1, "a/one", 0.3), row(30, "a/one", 0.2)], NOW);
    expect(activity.from).toBe("2026-11-14");
    expect(activity.to).toBe("2026-12-13");
    expect(activity.days).toHaveLength(30);
    expect(activity.days[0]).toEqual({ date: "2026-11-14", usd: 0.2 });
    expect(activity.days[1]).toEqual({ date: "2026-11-15", usd: 0 });
    expect(activity.days[29]).toEqual({ date: "2026-12-13", usd: 0.3 });
  });

  it("adds up a model's rows across days and providers", () => {
    const activity = activityData(
      [
        row(10, "a/one", 0.15, { requests: 3, promptTokens: 3000, completionTokens: 600 }),
        row(10, "a/one", 0.1, { requests: 2, promptTokens: 2000, completionTokens: 400 }),
        row(20, "a/one", 0.25, { requests: 5, promptTokens: 5000, completionTokens: 1000 }),
      ],
      NOW,
    );
    expect(activity.models).toEqual([
      { model: "a/one", usd: 0.5, requests: 10, promptTokens: 10000, completionTokens: 2000 },
    ]);
    expect(activity.days.find((d) => d.date === utcDay(NOW, 10))?.usd).toBe(0.25);
  });

  it("orders the models by cost, and by name where the cost is the same", () => {
    const activity = activityData([row(1, "b/cheap", 0.1), row(2, "c/dear", 2), row(3, "a/cheap", 0.1)], NOW);
    expect(activity.models.map((m) => m.model)).toEqual(["c/dear", "a/cheap", "b/cheap"]);
    expect(activity.total).toEqual({ usd: 2.2, requests: 3, promptTokens: 300, completionTokens: 30 });
  });

  it("leaves out a row for today or for a day before the 30", () => {
    const activity = activityData([row(0, "a/one", 5), row(31, "a/one", 7), row(1, "a/one", 1)], NOW);
    expect(activity.total.usd).toBe(1);
    expect(activity.days.reduce((sum, d) => sum + d.usd, 0)).toBe(1);
  });

  it("is 30 days of nothing when there are no rows", () => {
    const activity = activityData([], NOW);
    expect(activity.days.every((d) => d.usd === 0)).toBe(true);
    expect(activity.models).toEqual([]);
    expect(activity.total).toEqual({ usd: 0, requests: 0, promptTokens: 0, completionTokens: 0 });
  });

  it("does not show binary noise in a sum", () => {
    const activity = activityData([row(1, "a/one", 0.1), row(1, "a/one", 0.2)], NOW);
    expect(activity.days[29]?.usd).toBe(0.3);
    expect(activity.total.usd).toBe(0.3);
  });
});

describe("the balance (T3, T9, T10)", () => {
  // Fifty cents a day over the last seven days.
  const steady = activityData(
    [1, 2, 3, 4, 5, 6, 7].map((daysAgo) => row(daysAgo, "a/one", 0.5)),
    NOW,
  );

  it("is what was bought less what was used", () => {
    expect(balanceData({ bought: 50, used: 37.66 }, steady, 2)).toEqual({
      bought: 50,
      used: 37.66,
      remaining: 12.34,
      level: "ok",
      lowLine: 2,
      runwayDays: 24,
    });
  });

  it.each([
    [2, "ok"],
    [1.99, "low"],
    [0.01, "low"],
    [0, "empty"],
    [-0.25, "empty"],
  ] as const)("with %s left the level is %s", (remaining, level) => {
    expect(balanceData({ bought: 10, used: 10 - remaining }, steady, 2).level).toBe(level);
  });

  it("never warns of a low balance when the line is 0, only of an empty one", () => {
    expect(balanceData({ bought: 10, used: 9.99 }, steady, 0).level).toBe("ok");
    expect(balanceData({ bought: 10, used: 10 }, steady, 0).level).toBe("empty");
  });

  it("lasts whole days at the pace of the last seven", () => {
    expect(balanceData({ bought: 1.5, used: 0 }, steady, 2).runwayDays).toBe(3);
    expect(balanceData({ bought: 1.49, used: 0 }, steady, 2).runwayDays).toBe(2);
    expect(balanceData({ bought: 0.4, used: 0 }, steady, 2).runwayDays).toBe(0);
  });

  it("counts only the last seven days toward the pace", () => {
    const old = activityData([row(8, "a/one", 100), row(1, "a/one", 0.7)], NOW);
    // 0.70 over seven days is 0.10 a day.
    expect(balanceData({ bought: 5, used: 0 }, old, 2).runwayDays).toBe(50);
  });

  it("says nothing about how long it lasts without spend, without a balance, or without the activity", () => {
    expect(balanceData({ bought: 5, used: 0 }, activityData([], NOW), 2).runwayDays).toBeNull();
    expect(balanceData({ bought: 5, used: 5 }, steady, 2).runwayDays).toBeNull();
    expect(balanceData({ bought: 5, used: 6 }, steady, 2).runwayDays).toBeNull();
    expect(balanceData({ bought: 5, used: 0 }, null, 2).runwayDays).toBeNull();
  });
});

describe("the key (T2)", () => {
  const answer: KeyAnswer = {
    label: "sk-or-v1-abc...xyz",
    usage: 41.5,
    usageDaily: 0.42,
    usageWeekly: 3.1,
    usageMonthly: 9.87,
    limit: null,
    limitRemaining: null,
    limitReset: null,
    freeRequests: { used: 12, limit: 1000 },
    expiresAt: null,
  };

  it("has no limit when OpenRouter reports none", () => {
    expect(keyData(answer)).toEqual({
      label: "sk-or-v1-abc...xyz",
      spend: { today: 0.42, week: 3.1, month: 9.87, total: 41.5 },
      limit: null,
      freeRequests: { used: 12, limit: 1000 },
      expiresAt: null,
    });
  });

  it("carries the limit with what is left and when it resets", () => {
    const limited = keyData({ ...answer, limit: 20, limitRemaining: 10.13, limitReset: "monthly" });
    expect(limited.limit).toEqual({ usd: 20, remaining: 10.13, reset: "monthly" });
  });

  it("keeps a window OpenRouter did not report as null, not as zero", () => {
    const sparse = keyData({ ...answer, usageDaily: null, usageWeekly: null, freeRequests: null });
    expect(sparse.spend).toEqual({ today: null, week: null, month: 9.87, total: 41.5 });
    expect(sparse.freeRequests).toBeNull();
  });
});
