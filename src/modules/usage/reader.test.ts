import { describe, expect, it } from "vitest";
import { accountError, type Account, type ActivityRow } from "./account";
import { usageReader } from "./reader";
import { utcDay } from "./report";
import type { UsageReport } from "./types";

const START = new Date("2026-12-14T12:00:00Z");

const KEY = {
  label: "sk-or-v1-abc...xyz",
  usage: 41.5,
  usageDaily: 0.42,
  usageWeekly: 3.1,
  usageMonthly: 9.87,
  limit: null,
  limitRemaining: null,
  limitReset: null,
  freeRequests: null,
  expiresAt: null,
};

const ROWS: ActivityRow[] = [1, 2, 3, 4, 5, 6, 7].map((daysAgo) => ({
  date: utcDay(START, daysAgo),
  model: "a/one",
  usd: 0.5,
  requests: 1,
  promptTokens: 10,
  completionTokens: 1,
}));

/** An account that counts its calls, on a clock the test moves. */
function setup(overrides: Partial<Account> = {}) {
  const calls = { key: 0, credits: 0, activity: 0 };
  let time = START.getTime();
  const account: Account = {
    hasManagementKey: true,
    key: async () => {
      calls.key += 1;
      return KEY;
    },
    credits: async () => {
      calls.credits += 1;
      return { bought: 50, used: 37.66 };
    },
    activity: async () => {
      calls.activity += 1;
      return ROWS;
    },
    ...overrides,
  };
  const reader = usageReader({ account: () => account, lowLine: 2, now: () => new Date(time) });
  return {
    reader,
    calls,
    account,
    wait: (ms: number) => {
      time += ms;
    },
  };
}

const readAts = (report: UsageReport) =>
  [report.key, report.balance, report.activity].map((s) => (s.status === "setup" ? null : s.readAt));

describe("the report", () => {
  it("has the three sections, each with when it was read", async () => {
    const { reader } = setup();
    const report = await reader.report();
    expect(report.key).toMatchObject({ status: "ok", readAt: START.toISOString(), data: { label: KEY.label } });
    expect(report.balance).toMatchObject({ status: "ok", data: { remaining: 12.34, level: "ok", runwayDays: 24 } });
    expect(report.activity).toMatchObject({ status: "ok", data: { total: { usd: 3.5 } } });
  });

  it("asks for a management key instead of calling when there is none (T5)", async () => {
    const { reader, calls } = setup({ hasManagementKey: false });
    const report = await reader.report();
    expect(report.balance).toEqual({ status: "setup" });
    expect(report.activity).toEqual({ status: "setup" });
    expect(report.key.status).toBe("ok");
    expect(calls).toEqual({ key: 1, credits: 0, activity: 0 });
  });
});

describe("each section fails on its own (T7)", () => {
  it("shows a failed read in its own section and still reads the others", async () => {
    const { reader } = setup({
      credits: async () => {
        throw accountError("no_permission", "management");
      },
    });
    const report = await reader.report();
    expect(report.balance).toMatchObject({ status: "error", code: "no_permission", readAt: START.toISOString() });
    expect(report.key.status).toBe("ok");
    expect(report.activity.status).toBe("ok");
  });

  it("cannot say how long the balance lasts when the activity failed", async () => {
    const { reader } = setup({
      activity: async () => {
        throw accountError("rate_limited", "management");
      },
    });
    const report = await reader.report();
    expect(report.activity).toMatchObject({ status: "error", code: "rate_limited" });
    expect(report.balance).toMatchObject({ status: "ok", data: { remaining: 12.34, runwayDays: null } });
  });

  it("does not hide a bug as a failed read", async () => {
    const { reader } = setup({
      key: async () => {
        throw new TypeError("a bug");
      },
    });
    await expect(reader.report()).rejects.toThrow("a bug");
  });
});

describe("kept answers (T8)", () => {
  it("reuses an answer for 60 seconds and reads again after that", async () => {
    const { reader, calls, wait } = setup();
    const first = await reader.report();
    wait(59_999);
    expect(await reader.report()).toEqual(first);
    expect(calls).toEqual({ key: 1, credits: 1, activity: 1 });

    wait(1);
    const later = await reader.report();
    expect(calls).toEqual({ key: 2, credits: 2, activity: 2 });
    expect(readAts(later)).not.toEqual(readAts(first));
  });

  it("keeps a failed read as well", async () => {
    const { reader, calls } = setup({
      key: async () => {
        calls.key += 1;
        throw accountError("unreachable", "app");
      },
    });
    const first = await reader.report();
    expect(first.key).toMatchObject({ status: "error", code: "unreachable" });
    expect(await reader.report()).toEqual(first);
    expect(calls.key).toBe(1);
  });

  it("always calls on a refresh", async () => {
    const { reader, calls, wait } = setup();
    const first = await reader.report();
    wait(1_000);
    const fresh = await reader.report({ refresh: true });
    expect(calls).toEqual({ key: 2, credits: 2, activity: 2 });
    expect(readAts(fresh).every((at, i) => Date.parse(at ?? "") > Date.parse(readAts(first)[i] ?? ""))).toBe(true);
  });

  it("makes one call for each endpoint when two requests arrive at the same moment", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = { key: 0, credits: 0, activity: 0 };
    const slow: Account = {
      hasManagementKey: true,
      key: async () => {
        calls.key += 1;
        await held;
        return KEY;
      },
      credits: async () => {
        calls.credits += 1;
        await held;
        return { bought: 50, used: 37.66 };
      },
      activity: async () => {
        calls.activity += 1;
        await held;
        return ROWS;
      },
    };
    const reader = usageReader({ account: () => slow, lowLine: 2, now: () => START });
    const both = Promise.all([reader.report(), reader.report({ refresh: true })]);
    release();
    const [one, two] = await both;
    expect(calls).toEqual({ key: 1, credits: 1, activity: 1 });
    expect(two).toEqual(one);
  });

  it("reads again after forget", async () => {
    const { reader, calls } = setup();
    await reader.report();
    reader.forget();
    await reader.report();
    expect(calls).toEqual({ key: 2, credits: 2, activity: 2 });
  });
});
