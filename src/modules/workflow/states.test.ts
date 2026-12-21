import { describe, expect, it } from "vitest";
import type { Reports } from "./events";
import type { FeatureFacts, ProjectFacts } from "./facts";
import { STAGE_NUMBERS, type StageNo } from "./method";
import { stagesOf } from "./states";
import { pullOf } from "./github/test-kit";
import { NOW, daysAgo, factsOf, feature, minutesAgo, project } from "./test-kit";
import type { Miss } from "./types";

const reported = (...stages: StageNo[]): Reports => new Map(stages.map((s) => [s, { count: 2, last: minutesAgo(3) }]));
const miss = (pr: number | null, id = "m"): Miss => ({ id, what: "Something got through", stage: 5, fix: "rule", pr });
const base = { project: project(), feature: feature("alpha"), reports: undefined, misses: [], github: null, now: NOW };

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

describe("the states of a feature with GitHub's facts (W7)", () => {
  const withFacts = (
    own: Partial<FeatureFacts>,
    over: { reports?: Reports; misses?: Miss[]; facts?: Partial<ProjectFacts> } = {},
  ) =>
    stagesOf({
      ...base,
      reports: over.reports,
      misses: over.misses ?? [],
      github: { facts: factsOf({ "f-alpha": own }, over.facts), upkeepMaxAgeDays: 8 },
    });
  const checks = (...conclusions: (string | null)[]) =>
    conclusions.map((conclusion, i) => ({
      name: i === 0 ? "lint" : "test",
      status: conclusion === null ? "in_progress" : "completed",
      conclusion,
    }));

  it("lets GitHub verify a stage that no event reported", () => {
    const stages = withFacts({ spec: { found: true, marker: true } });
    expect(stages[0]).toEqual({
      stage: 1,
      name: "Specify",
      state: "verified",
      reported: false,
      detail: "`specs/alpha.md` is on `main`.",
      evidence: { label: "specs/alpha.md", url: "https://github.com/mock/tracked/blob/main/specs/alpha.md" },
    });
    // The project's own files are there too.
    expect(stages[1]).toMatchObject({ state: "verified", reported: false });
  });

  it("verifies nothing that only events speak for, whatever they say", () => {
    const stages = withFacts({}, { reports: reported(...STAGE_NUMBERS), facts: { instructionFile: false } });
    expect(stages.map((s) => s.state)).toEqual(Array(8).fill("reported"));
    expect(stages.every((s) => s.reported)).toBe(true);
  });

  it("keeps a failed and a waiting stage as GitHub has them when an event reports the stage", () => {
    const own: Partial<FeatureFacts> = {
      pull: pullOf(2),
      head: "head2",
      checks: checks("success", "failure"),
      reviews: [],
    };
    const quiet = withFacts(own);
    expect(quiet[4]).toMatchObject({ state: "failed", reported: false });
    expect(quiet[5]).toMatchObject({ state: "waiting", reported: false });
    const loud = withFacts(own, { reports: reported(5, 6) });
    expect(loud[4]).toMatchObject({ state: "failed", reported: true, detail: quiet[4]?.detail });
    expect(loud[5]).toMatchObject({ state: "waiting", reported: true, detail: quiet[5]?.detail });
    expect(loud[5]?.evidence).toEqual({ label: "Pull request 2", url: "https://github.com/mock/tracked/pull/2" });
  });

  it("says what GitHub shows of a stage it is silent on, with and without an event", () => {
    const own: Partial<FeatureFacts> = {
      pull: pullOf(2),
      head: "b900000aaaa",
      checks: checks("success", null),
      reviews: [],
    };
    expect(withFacts(own)[4]).toMatchObject({
      state: "not_started",
      reported: false,
      detail: "1 of 2 checks is still running on `b900000`: `test`.",
    });
    expect(withFacts(own, { reports: reported(5) })[4]).toMatchObject({
      state: "reported",
      reported: true,
      detail:
        "2 events reported work on this stage, the latest 3 minutes ago, and 1 of 2 checks is still running on `b900000`: `test`.",
    });
  });

  it("is not started, with the reason, where GitHub has nothing and no event came", () => {
    const stages = withFacts({});
    expect(stages[0]).toMatchObject({ state: "not_started", detail: "`specs/alpha.md` is not on `main`." });
    expect(stages[3]).toMatchObject({ state: "not_started", detail: "The branch `alpha` is not on GitHub." });
    expect(stages.every((s) => /^[A-Z`0-9].*\.$/.test(s.detail))).toBe(true);
  });

  it("closes the loop only on a merged pull request, and waits on the owner for a miss without one", () => {
    const facts = { pulls: { 4: "merged", 5: "open" } as const };
    expect(withFacts({}, { misses: [miss(4)], facts })[6]).toMatchObject({ state: "verified" });
    expect(withFacts({}, { misses: [miss(4, "a"), miss(5, "b")], facts })[6]).toMatchObject({ state: "waiting" });
    expect(withFacts({}, { misses: [miss(4, "a"), miss(null, "b")], facts })[6]).toMatchObject({ state: "waiting" });
    // An event on the lessons log changes none of it.
    expect(withFacts({}, { misses: [miss(5)], facts, reports: reported(7) })[6]).toMatchObject({
      state: "waiting",
      reported: true,
    });
  });

  it("falls back to the owner's list for a miss whose pull request the read did not cover", () => {
    const stage = withFacts({}, { misses: [miss(12)], facts: { pulls: {} } })[6];
    expect(stage).toMatchObject({
      state: "reported",
      detail: "The miss names a pull request, and GitHub has not confirmed a merge.",
    });
  });

  it("falls back to the events for a feature the read did not cover", () => {
    const stages = stagesOf({
      ...base,
      reports: reported(4),
      github: { facts: factsOf({ "f-other": {} }), upkeepMaxAgeDays: 8 },
    });
    expect(stages[3]).toMatchObject({
      state: "reported",
      detail: "2 events reported work on this stage, the latest 3 minutes ago, and GitHub has not confirmed it.",
    });
    expect(stages[0]).toMatchObject({ state: "not_started", detail: "Nothing has reported this stage yet." });
    // The project's files are the same for every feature.
    expect(stages[1]).toMatchObject({ state: "verified" });
  });

  it("fails Maintain when the last scheduled run is older than the days allowed", () => {
    const upkeep = (days: number) => ({
      upkeep: [
        {
          status: "completed",
          conclusion: "success",
          startedAt: daysAgo(days).toISOString(),
          url: "https://github.com/mock/tracked/actions/runs/800",
        },
      ],
    });
    expect(withFacts({}, { facts: upkeep(2) })[7]).toMatchObject({ state: "verified" });
    expect(withFacts({}, { facts: upkeep(20) })[7]).toMatchObject({ state: "failed" });
    expect(withFacts({}, { facts: upkeep(20) })[7]?.detail).toContain("20 days");
  });
});
