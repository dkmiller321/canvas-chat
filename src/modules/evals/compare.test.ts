import { describe, expect, it } from "vitest";
import { compareLine, formatCap, formatCost, formatSeconds, totalsOf, type Totals } from "./compare";

const totals = (over: Partial<Totals> = {}): Totals => ({
  passed: 40,
  failed: 2,
  notRun: 0,
  cost: 0.1,
  medianMs: 2000,
  ...over,
});

describe("totalsOf", () => {
  it("adds up a model's groups", () => {
    const summary = {
      model: "m",
      cost: 0.5,
      medianMs: 120,
      groups: [
        { group: "title", passed: 3, failed: 0, notRun: 1, firstTry: null },
        { group: "edit-document", passed: 4, failed: 1, notRun: 0, firstTry: 3 },
      ],
    };
    expect(totalsOf(summary)).toEqual({ passed: 7, failed: 1, notRun: 1, cost: 0.5, medianMs: 120 });
  });
});

describe("compareLine", () => {
  it("says how many fewer or more attempts passed, as counts", () => {
    expect(compareLine("a/first", totals(), totals({ passed: 35, failed: 7 }))).toBe(
      "5 fewer attempts passed than on a/first (35 of 42, against 40 of 42); about as fast; 1× the cost.",
    );
    expect(compareLine("a/first", totals(), totals({ passed: 41, failed: 1 }))).toContain("1 more attempt passed");
    expect(compareLine("a/first", totals(), totals())).toContain("As many attempts passed as on a/first");
  });

  it("leaves attempts that did not run out of both counts", () => {
    const line = compareLine("a/first", totals(), totals({ passed: 30, failed: 2, notRun: 10 }));
    expect(line).toContain("(30 of 32, against 40 of 42)");
  });

  it("gives speed as times faster or slower", () => {
    expect(compareLine("a", totals(), totals({ medianMs: 5000 }))).toContain("; 2.5× slower;");
    expect(compareLine("a", totals(), totals({ medianMs: 500 }))).toContain("; 4× faster;");
    expect(compareLine("a", totals(), totals({ medianMs: 2050 }))).toContain("; about as fast;");
  });

  it("says nothing about speed when a model has no timed attempt", () => {
    const line = compareLine("a", totals(), totals({ passed: 0, failed: 0, notRun: 42, medianMs: 0, cost: 0 }));
    expect(line).toBe("40 fewer attempts passed than on a (0 of 0, against 40 of 42); 0× the cost.");
  });

  it("gives cost as a multiple, or as amounts when the first model was free", () => {
    expect(compareLine("a", totals(), totals({ cost: 1.25 }))).toContain("13× the cost.");
    expect(compareLine("a", totals(), totals({ cost: 0.0042 }))).toContain("0.042× the cost.");
    expect(compareLine("a", totals({ cost: 0 }), totals({ cost: 0.3 }))).toContain("cost $0.300, against $0.00.");
  });
});

describe("formatting", () => {
  it("keeps three decimals under a dollar", () => {
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.0004)).toBe("under $0.001");
    expect(formatCost(0.252)).toBe("$0.252");
    expect(formatCost(2)).toBe("$2.00");
    expect(formatCost(12.345)).toBe("$12.35");
  });

  it("shows a cap as it was typed", () => {
    expect(formatCap(2)).toBe("$2.00");
    expect(formatCap(0.25)).toBe("$0.25");
    expect(formatCap(0.005)).toBe("$0.005");
  });

  it("shows tenths of a second up to ten seconds", () => {
    expect(formatSeconds(111)).toBe("0.1 s");
    expect(formatSeconds(2450)).toBe("2.5 s");
    expect(formatSeconds(48_600)).toBe("49 s");
  });
});
