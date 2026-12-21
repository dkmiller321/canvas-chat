import { describe, expect, it } from "vitest";
import type { Reports } from "./events";
import { STAGE_NUMBERS, type StageNo } from "./method";
import { stagesOf } from "./states";
import { NOW, feature, minutesAgo, project } from "./test-kit";
import type { Miss } from "./types";

const reported = (...stages: StageNo[]): Reports => new Map(stages.map((s) => [s, { count: 2, last: minutesAgo(3) }]));
const miss = (pr: number | null, id = "m"): Miss => ({ id, what: "Something got through", stage: 5, fix: "rule", pr });
const base = { project: project(), feature: feature("alpha"), reports: undefined, misses: [], now: NOW };

describe("the states of a feature with events and no facts from GitHub (W6, W7)", () => {
  it("starts with eight stages, none started, each with a sentence", () => {
    const stages = stagesOf(base);
    expect(stages.map((s) => s.stage)).toEqual([...STAGE_NUMBERS]);
    expect(stages.map((s) => s.name)).toEqual([
      "Specify",
      "Prepare",
      "Define done",
      "Build",
      "Verify",
      "Review",
      "Close loop",
      "Maintain",
    ]);
    for (const stage of stages) {
      expect(stage).toMatchObject({ state: "not_started", reported: false, evidence: null });
      expect(stage.detail).toMatch(/\.$/);
    }
  });

  it("verifies nothing, whatever the events say", () => {
    const stages = stagesOf({ ...base, reports: reported(...STAGE_NUMBERS) });
    expect(stages.map((s) => s.state)).toEqual(Array(8).fill("reported"));
    expect(stages.every((s) => s.reported && s.evidence === null)).toBe(true);
    expect(stages.some((s) => s.state === "verified")).toBe(false);
    expect(stages[0]?.detail).toBe(
      "2 events reported work on this stage, the latest 3 minutes ago, and GitHub has not confirmed it.",
    );
  });

  it("reports only the stages that have an event", () => {
    const stages = stagesOf({ ...base, reports: reported(1, 4) });
    expect(stages.map((s) => s.state)).toEqual([
      "reported",
      "not_started",
      "not_started",
      "reported",
      "not_started",
      "not_started",
      "not_started",
      "not_started",
    ]);
  });
});

describe("Close loop from the owner's own list", () => {
  const stage7 = (misses: Miss[], reports?: Reports) => stagesOf({ ...base, misses, reports })[6];

  it("is not started with no miss, and reported when an event touched the lessons log", () => {
    expect(stage7([])).toMatchObject({
      state: "not_started",
      reported: false,
      detail: "No miss is logged for this feature.",
    });
    expect(stage7([], reported(7))).toMatchObject({ state: "reported", reported: true });
  });

  it("waits on the owner while a miss has no pull request, whatever the events say", () => {
    expect(stage7([miss(null)])).toMatchObject({ state: "waiting", detail: "1 of 1 miss has no pull request yet." });
    expect(stage7([miss(12, "a"), miss(null, "b"), miss(null, "c")])).toMatchObject({
      state: "waiting",
      detail: "2 of 3 misses have no pull request yet.",
    });
    expect(stage7([miss(null)], reported(7))).toMatchObject({ state: "waiting", reported: true });
  });

  it("is reported, and no more, once every miss names a pull request", () => {
    expect(stage7([miss(12)])).toMatchObject({ state: "reported", reported: false });
    expect(stage7([miss(12, "a"), miss(13, "b")])?.detail).toBe(
      "All 2 misses name a pull request, and GitHub has not confirmed a merge.",
    );
  });
});

describe("Maintain without facts", () => {
  it("says so when the project names no upkeep workflow", () => {
    const stages = stagesOf({ ...base, project: project({ upkeepWorkflow: null }) });
    expect(stages[7]).toMatchObject({ state: "not_started", detail: "The project names no upkeep workflow." });
  });
});
