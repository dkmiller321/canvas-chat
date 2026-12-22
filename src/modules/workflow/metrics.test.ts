import { describe, expect, it } from "vitest";
import { metricsOf } from "./metrics";
import type { MissView } from "./types";

type Counted = Pick<MissView, "stage" | "fix" | "state">;
const miss = (stage: Counted["stage"], fix: Counted["fix"], state: Counted["state"]): Counted => ({
  stage,
  fix,
  state,
});

describe("the loop metrics (W17)", () => {
  it("is all zeros for a project with no miss, with the stage names", () => {
    const metrics = metricsOf([], true);
    expect(metrics).toMatchObject({ misses: 0, closed: 0, rules: 0, tests: 0, mostMissed: null });
    expect(metrics.byStage.map((s) => [s.stage, s.name, s.misses])).toEqual([
      [1, "Specify", 0],
      [2, "Prepare", 0],
      [3, "Define done", 0],
      [4, "Build", 0],
      [5, "Verify", 0],
      [6, "Review", 0],
      [7, "Close loop", 0],
      [8, "Maintain", 0],
    ]);
  });

  it("counts the misses, the closed loops, and the rules and the tests among them", () => {
    const metrics = metricsOf(
      [miss(5, "rule", "closed"), miss(5, "test", "open"), miss(3, "rule", "open"), miss(5, "test", "closed")],
      true,
    );
    expect(metrics).toMatchObject({ misses: 4, closed: 2, rules: 1, tests: 1, mostMissed: 5 });
    expect(metrics.byStage.map((s) => s.misses)).toEqual([0, 0, 1, 0, 3, 0, 0, 0]);
  });

  it("gives a tie to the earlier stage", () => {
    expect(metricsOf([miss(5, "rule", "open"), miss(3, "rule", "open")], true).mostMissed).toBe(3);
    expect(
      metricsOf([miss(5, "rule", "open"), miss(5, "rule", "open"), miss(3, "rule", "open")], true).mostMissed,
    ).toBe(5);
    expect(
      metricsOf(
        [miss(8, "rule", "open"), miss(1, "rule", "open"), miss(8, "test", "open"), miss(1, "test", "open")],
        true,
      ).mostMissed,
    ).toBe(1);
  });

  it("does not know what is closed while GitHub's facts are missing", () => {
    const metrics = metricsOf([miss(5, "rule", "unknown"), miss(3, "test", "open")], false);
    expect(metrics).toMatchObject({ misses: 2, closed: null, rules: null, tests: null, mostMissed: 3 });
  });
});
