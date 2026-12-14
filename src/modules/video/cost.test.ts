import { describe, expect, it } from "vitest";
import { costByKind, fitsUnderCap, formatUsd, resolveCost, spentInWindow, SPEND_WINDOW_MS } from "./cost";

describe("resolveCost", () => {
  it("is the cost the provider reported", () => {
    expect(resolveCost(0.037, 0.04)).toEqual({ usd: 0.037, source: "reported" });
    expect(resolveCost(0, 0.04)).toEqual({ usd: 0, source: "reported" });
  });

  it("is the list price, marked as an estimate, when nothing was reported", () => {
    expect(resolveCost(null, 0.04)).toEqual({ usd: 0.04, source: "estimated" });
  });

  it("is nothing when there is no list price either", () => {
    expect(resolveCost(null, null)).toBeNull();
  });

  it("does not take a number that cannot be a cost", () => {
    expect(resolveCost(Number.NaN, 0.04)).toEqual({ usd: 0.04, source: "estimated" });
    expect(resolveCost(-1, null)).toBeNull();
  });
});

describe("spentInWindow", () => {
  const now = new Date("2026-01-02T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("adds up the last 24 hours and nothing older", () => {
    const rows = [
      { usd: 0.5, createdAt: ago(1_000) },
      { usd: 0.04, createdAt: ago(SPEND_WINDOW_MS - 1) },
      { usd: 100, createdAt: ago(SPEND_WINDOW_MS) },
      { usd: 100, createdAt: ago(SPEND_WINDOW_MS + 60_000) },
    ];
    expect(spentInWindow(rows, now)).toBe(0.54);
  });

  it("has no floating-point noise", () => {
    const rows = [0.1, 0.2, 0.001].map((usd) => ({ usd, createdAt: ago(1) }));
    expect(spentInWindow(rows, now)).toBe(0.301);
  });
});

describe("fitsUnderCap", () => {
  it("refuses a step that would pass the cap", () => {
    expect(fitsUnderCap(4.7, 0.5, 5)).toBe(false);
    expect(fitsUnderCap(4.7, 0.04, 5)).toBe(true);
  });

  it("allows a step that brings the spend exactly to the cap", () => {
    expect(fitsUnderCap(4.5, 0.5, 5)).toBe(true);
    expect(fitsUnderCap(4.96, 0.04, 5)).toBe(true); // 4.96 + 0.04 is 5.000000000000001 in floating point
  });

  it("allows a step with no known price only while the cap is not reached", () => {
    expect(fitsUnderCap(4.99, null, 5)).toBe(true);
    expect(fitsUnderCap(5, null, 5)).toBe(false);
  });

  it("refuses everything at a cap of zero", () => {
    expect(fitsUnderCap(0, 0.04, 0)).toBe(false);
    expect(fitsUnderCap(0, null, 0)).toBe(false);
  });
});

describe("costByKind", () => {
  it("adds a clip's spend rows up by step", () => {
    const rows = [
      { kind: "text", usd: 0.001 },
      { kind: "text", usd: 0.001 },
      { kind: "image", usd: 0.04 },
      { kind: "image", usd: 0.04 },
      { kind: "video", usd: 0.5 },
    ] as const;
    expect(costByKind(rows)).toEqual({ text: 0.002, image: 0.08, video: 0.5, total: 0.582 });
  });

  it("is zero for a clip that has cost nothing", () => {
    expect(costByKind([])).toEqual({ text: 0, image: 0, video: 0, total: 0 });
  });
});

describe("formatUsd", () => {
  it("shows dollars with two decimals", () => {
    expect(formatUsd(0.5)).toBe("$0.50");
    expect(formatUsd(0.04)).toBe("$0.04");
    expect(formatUsd(5)).toBe("$5.00");
  });
});
