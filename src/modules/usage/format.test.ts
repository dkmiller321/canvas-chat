import { describe, expect, it } from "vitest";
import { axisTicks, tickLabel } from "./axis";
import { formatCount, formatDate, formatDay, formatRunway, formatTime, formatUsd } from "./format";

describe("money on the Usage page (docs/E2E_TESTS.md §8.3)", () => {
  it.each([
    [12.34, "$12.34"],
    [50, "$50.00"],
    [1, "$1.00"],
    [1234.5, "$1,234.50"],
    [0.42, "$0.420"],
    [0.3, "$0.300"],
    [0.0004, "<$0.001"],
    [0.9996, "$1.00"],
    [0, "$0.00"],
    [-0.25, "-$0.250"],
    [-3, "-$3.00"],
    [-0.0001, "<$0.001"],
  ])("writes %s as %s", (usd, text) => {
    expect(formatUsd(usd)).toBe(text);
  });

  it("writes counts with thousands separators", () => {
    expect(formatCount(70000)).toBe("70,000");
    expect(formatCount(12)).toBe("12");
  });
});

describe("dates and times", () => {
  it("writes a UTC day and a date without moving them into another zone", () => {
    expect(formatDay("2026-12-13")).toBe("Dec 13");
    expect(formatDay("2026-11-01")).toBe("Nov 1");
    expect(formatDate("2027-06-30T00:00:00.000Z")).toBe("Jun 30, 2027");
    expect(formatDate("2027-06-30T23:59:59.000Z")).toBe("Jun 30, 2027");
  });

  it("marks a time as UTC where the reader's zone is not known", () => {
    expect(formatTime("2026-12-14T19:32:10.000Z", "utc")).toBe("7:32 PM UTC");
    expect(formatTime("2026-12-14T19:32:10.000Z", "local")).toMatch(/^\d{1,2}:32 [AP]M$/);
  });

  it.each([
    [0, "less than a day"],
    [1, "about 1 day"],
    [24, "about 24 days"],
    [1500, "about 1,500 days"],
  ])("says a balance of %s days lasts %s", (days, text) => {
    expect(formatRunway(days)).toBe(text);
  });
});

describe("the chart's dollar axis", () => {
  it.each([
    [1, [0, 0.5, 1]],
    [0.3, [0, 0.1, 0.2, 0.3]],
    [0.7, [0, 0.25, 0.5, 0.75]],
    [12.5, [0, 5, 10, 15]],
    [2, [0, 1, 2]],
    [47, [0, 20, 40, 60]],
    [0.0004, [0, 0.0002, 0.0004]],
  ])("ends a day of %s on a round amount: %j", (max, ticks) => {
    expect(axisTicks(max)).toEqual(ticks);
  });

  it("always has two or three steps, and reaches the highest day", () => {
    for (let max = 0.013; max < 900; max *= 1.37) {
      const ticks = axisTicks(max);
      expect(ticks.length, String(max)).toBeGreaterThanOrEqual(3);
      expect(ticks.length, String(max)).toBeLessThanOrEqual(4);
      expect(ticks[ticks.length - 1], String(max)).toBeGreaterThanOrEqual(max);
    }
  });

  it("labels the ticks with the decimals the axis needs", () => {
    expect(axisTicks(12.5).map((t, _, all) => tickLabel(t, all))).toEqual(["$0", "$5", "$10", "$15"]);
    expect(axisTicks(1).map((t, _, all) => tickLabel(t, all))).toEqual(["$0.00", "$0.50", "$1.00"]);
    expect(axisTicks(7).map((t, _, all) => tickLabel(t, all))).toEqual(["$0.00", "$2.50", "$5.00", "$7.50"]);
    expect(axisTicks(0.004).map((t, _, all) => tickLabel(t, all))).toEqual(["$0.000", "$0.002", "$0.004"]);
  });
});
