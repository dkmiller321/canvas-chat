import { describe, expect, it } from "vitest";
import type { FeatureFacts, ProjectFacts } from "./facts";
import type { Check, Review, Run } from "./github/client";
import { commitAt, pullOf } from "./github/test-kit";
import type { StageNo } from "./method";
import { NOW, daysAgo, feature, project, unknownFeature as nothing } from "./test-kit";
import type { Miss, PullState } from "./types";
import { latestReviews, verdictOf, type VerdictInput } from "./verdicts";

const R = "https://github.com/mock/tracked";

type Setup = {
  own?: Partial<FeatureFacts>;
  facts?: Partial<ProjectFacts>;
  input?: Partial<VerdictInput>;
};

/** GitHub's verdict on one stage of the feature `alpha`. */
function verdict(stage: StageNo, { own = {}, facts = {}, input = {} }: Setup = {}) {
  const tracked = input.feature ?? feature("alpha");
  return verdictOf(stage, {
    project: project(),
    feature: tracked,
    facts: {
      defaultBranch: "main",
      instructionFile: true,
      ciWorkflow: true,
      upkeep: null,
      features: { [tracked.id]: { ...nothing, ...own } },
      pulls: {},
      ...facts,
    },
    misses: [],
    now: NOW,
    upkeepMaxAgeDays: 8,
    ...input,
  });
}

const check = (
  name: string,
  conclusion: string | null,
  status = conclusion === null ? "in_progress" : "completed",
): Check => ({
  name,
  status,
  conclusion,
});
const reviewOf = (reviewer: string, state: string): Review => ({ reviewer, state });
const run = (days: number, conclusion: string | null = "success", status = "completed"): Run => ({
  status,
  conclusion,
  startedAt: daysAgo(days).toISOString(),
  url: `${R}/actions/runs/800`,
});
const miss = (pr: number | null, id = `m${pr}`): Miss => ({ id, what: "A miss", stage: 5, fix: "rule", pr });

describe("1 Specify", () => {
  it("is verified when the spec is on the default branch", () => {
    expect(verdict(1, { own: { spec: { found: true, marker: true } } })).toEqual({
      state: "verified",
      detail: "`specs/alpha.md` is on `main`.",
      evidence: { label: "specs/alpha.md", url: `${R}/blob/main/specs/alpha.md` },
    });
  });

  it("is silent when the spec is not there, and points at nothing", () => {
    expect(verdict(1)).toEqual({ state: null, clause: "`specs/alpha.md` is not on `main`", evidence: null });
  });

  it("needs the marker when one is set", () => {
    const marked = feature("alpha", { specPath: "docs/PRD.md", specMarker: "## Addendum F" });
    const held = verdict(1, { own: { spec: { found: true, marker: true } }, input: { feature: marked } });
    expect(held).toMatchObject({
      state: "verified",
      detail: "`docs/PRD.md` is on `main` and holds the line `## Addendum F`.",
    });
    const absent = verdict(1, { own: { spec: { found: true, marker: false } }, input: { feature: marked } });
    expect(absent).toEqual({
      state: null,
      clause: "`docs/PRD.md` is on `main` with no line that starts with `## Addendum F`",
      evidence: { label: "docs/PRD.md", url: `${R}/blob/main/docs/PRD.md` },
    });
  });

  it("links to the repository's own default branch, with each part of the path escaped", () => {
    const odd = feature("alpha", { specPath: "docs/my spec#1.md" });
    const found = verdict(1, {
      own: { spec: { found: true, marker: true } },
      facts: { defaultBranch: "release/1.x" },
      input: { feature: odd },
    });
    expect(found?.evidence?.url).toBe(`${R}/blob/release/1.x/docs/my%20spec%231.md`);
  });
});

describe("2 Prepare", () => {
  it("is verified when the instruction file and the CI workflow are both there", () => {
    expect(verdict(2)).toEqual({
      state: "verified",
      detail: "`CLAUDE.md` and `.github/workflows/ci.yml` are on `main`.",
      evidence: { label: "CLAUDE.md", url: `${R}/blob/main/CLAUDE.md` },
    });
  });

  it("is silent with one missing, and still points at the instruction file when that is there", () => {
    expect(verdict(2, { facts: { ciWorkflow: false } })).toEqual({
      state: null,
      clause: "`.github/workflows/ci.yml` is not on `main`",
      evidence: { label: "CLAUDE.md", url: `${R}/blob/main/CLAUDE.md` },
    });
    expect(verdict(2, { facts: { instructionFile: false } })).toEqual({
      state: null,
      clause: "`CLAUDE.md` is not on `main`",
      evidence: null,
    });
    expect(verdict(2, { facts: { instructionFile: false, ciWorkflow: false } })).toMatchObject({
      state: null,
      clause: "`CLAUDE.md` and `.github/workflows/ci.yml` are not on `main`",
    });
  });

  it("is a fact about the project: it needs nothing of the feature", () => {
    expect(verdict(2, { facts: { features: {} } })?.state).toBe("verified");
  });
});

describe("3 Define done", () => {
  const tests = commitAt("a100000aaaa", 1);
  const code = commitAt("a200000bbbb", 2);
  const evidence = { label: "Commit a100000", url: `${R}/commit/a100000aaaa` };

  it("is verified when the tests' first commit is an ancestor of the implementation's", () => {
    expect(verdict(3, { own: { tests, code, order: "tests_first" } })).toEqual({
      state: "verified",
      detail: "The tests' first commit `a100000` came before the implementation's first commit `a200000`.",
      evidence,
    });
  });

  it("is verified with tests and no implementation yet", () => {
    expect(verdict(3, { own: { tests } })).toEqual({
      state: "verified",
      detail: "The tests were first committed in `a100000`, and there is no implementation yet.",
      evidence,
    });
  });

  it("fails when the implementation was committed first", () => {
    const failed = verdict(3, { own: { tests, code, order: "code_first" } });
    expect(failed).toMatchObject({ state: "failed", evidence });
    expect(failed?.state === "failed" && failed.detail).toContain(
      "implementation's first commit `a200000` came before",
    );
  });

  it("fails when both were first committed together", () => {
    expect(verdict(3, { own: { tests, code: tests, order: "same_commit" } })).toMatchObject({
      state: "failed",
      detail: "The tests and the implementation were first committed together, in `a100000`.",
    });
  });

  it("fails with an implementation and no tests, and has no commit of the tests to point at", () => {
    expect(verdict(3, { own: { code } })).toEqual({
      state: "failed",
      detail: "The implementation was first committed in `a200000`, and there are no tests.",
      evidence: null,
    });
  });

  it("fails when neither commit is an ancestor of the other, and says the order cannot be shown", () => {
    const failed = verdict(3, { own: { tests, code, order: "unrelated" } });
    expect(failed?.state).toBe("failed");
    expect(failed?.state === "failed" && failed.detail).toContain("the order cannot be shown");
  });

  it("is silent with neither tests nor implementation", () => {
    expect(verdict(3)).toEqual({
      state: null,
      clause: "no commit touches its test paths or its implementation paths",
      evidence: null,
    });
  });
});

describe("4 Build", () => {
  const latest = commitAt("b9", 7, "stage 4: beta build");

  it("is verified when the branch is ahead, and points at its commits", () => {
    expect(verdict(4, { own: { branch: { ahead: 1, latest: commitAt("c9", 8, "wip") } } })).toEqual({
      state: "verified",
      detail: '`alpha` is 1 commit ahead of `main`, the latest "wip".',
      evidence: { label: "Commits on alpha", url: `${R}/commits/alpha` },
    });
  });

  it("is verified with a pull request, and points at it", () => {
    expect(verdict(4, { own: { branch: { ahead: 3, latest }, pull: pullOf(2) } })).toEqual({
      state: "verified",
      detail:
        '`alpha` is 3 commits ahead of `main`, the latest "stage 4: beta build", and pull request 2 from `alpha` is open.',
      evidence: { label: "Pull request 2", url: `${R}/pull/2` },
    });
  });

  it("is verified by a pull request whose branch is deleted", () => {
    expect(verdict(4, { own: { pull: pullOf(1, "merged") } })).toMatchObject({
      state: "verified",
      detail: "Pull request 1 from `alpha` is merged.",
      evidence: { url: `${R}/pull/1` },
    });
    expect(verdict(4, { own: { pull: pullOf(6, "closed") } })).toMatchObject({
      state: "verified",
      detail: "Pull request 6 from `alpha` was closed without merging.",
    });
  });

  it("is silent for a branch that is not ahead and has no pull request", () => {
    expect(verdict(4, { own: { branch: { ahead: 0, latest: null } } })).toEqual({
      state: null,
      clause: "`alpha` is not ahead of `main`",
      evidence: { label: "Commits on alpha", url: `${R}/commits/alpha` },
    });
  });

  it("is silent for a branch that is not on GitHub", () => {
    expect(verdict(4)).toEqual({ state: null, clause: "the branch `alpha` is not on GitHub", evidence: null });
  });

  it("leaves out the latest commit when the answer did not hold it, and keeps a branch's slashes in the link", () => {
    const slashed = feature("alpha", { branch: "feature/csv export" });
    const far = verdict(4, { own: { branch: { ahead: 300, latest: null } }, input: { feature: slashed } });
    expect(far).toMatchObject({
      state: "verified",
      detail: "`feature/csv export` is 300 commits ahead of `main`.",
      evidence: { url: `${R}/commits/feature/csv%20export` },
    });
  });
});

describe("5 Verify", () => {
  const head = "b900000000000000000000000000000000000000";
  const evidence = { label: "Checks on b900000", url: `${R}/commit/${head}/checks` };
  const on = (checks: Check[]) => verdict(5, { own: { head, checks } });

  it("is verified when every check run succeeded", () => {
    expect(on([check("test", "success"), check("lint", "success")])).toEqual({
      state: "verified",
      detail: "2 of 2 checks passed on `b900000`.",
      evidence,
    });
  });

  it("counts a skipped and a neutral check as passed", () => {
    expect(on([check("test", "success"), check("docs", "skipped"), check("advice", "neutral")])).toMatchObject({
      state: "verified",
      detail: "3 of 3 checks passed on `b900000`: 1 succeeded, and 2 were skipped or neutral.",
    });
  });

  it.each([
    ["failure", "`test` failed"],
    ["cancelled", "`test` was cancelled"],
    ["timed_out", "`test` timed out"],
  ])("fails when a check run ended as %s, and names it", (conclusion, words) => {
    expect(on([check("test", conclusion), check("lint", "success")])).toEqual({
      state: "failed",
      detail: `1 of 2 checks passed on \`b900000\`; ${words}.`,
      evidence,
    });
  });

  it("names every check that failed", () => {
    const failed = on([
      check("test", "failure"),
      check("e2e", "failure"),
      check("deploy", "cancelled"),
      check("lint", "success"),
    ]);
    expect(failed).toMatchObject({
      state: "failed",
      detail: "1 of 4 checks passed on `b900000`; `test` and `e2e` failed; `deploy` was cancelled.",
    });
  });

  it("is silent while a check is still running, with the count in its clause", () => {
    expect(on([check("test", null), check("lint", "success")])).toEqual({
      state: null,
      clause: "1 of 2 checks is still running on `b900000`: `test`",
      evidence,
    });
    expect(on([check("test", null, "queued"), check("lint", null, "waiting")])).toMatchObject({
      state: null,
      clause: "2 of 2 checks are still running on `b900000`: `test` and `lint`",
    });
  });

  it("fails on a check that failed beside one still running", () => {
    expect(on([check("test", "failure"), check("lint", null)])).toMatchObject({
      state: "failed",
      detail: "0 of 2 checks passed on `b900000`; `test` failed; `lint` is still running.",
    });
  });

  it("is silent with no check runs", () => {
    expect(on([])).toEqual({ state: null, clause: "`b900000` has no check runs", evidence: null });
    expect(verdict(5, { own: { head, checks: null } })).toMatchObject({ state: null, evidence: null });
  });

  it("is silent with no commit of the feature's own", () => {
    expect(verdict(5)).toEqual({
      state: null,
      clause: "it has no commit of its own for checks to run on",
      evidence: null,
    });
  });

  it("neither verifies nor fails on a conclusion the table does not name", () => {
    const waitingOn = on([check("deploy", "action_required"), check("old", "stale"), check("lint", "success")]);
    expect(waitingOn).toMatchObject({ state: null });
    expect(waitingOn?.state === null && waitingOn.clause).toContain(
      "`deploy` and `old` ended with neither a pass nor a failure (action required and stale)",
    );
  });
});

describe("6 Review", () => {
  const evidence = { label: "Pull request 2", url: `${R}/pull/2` };
  const on = (reviews: Review[], state: PullState = "open") => verdict(6, { own: { pull: pullOf(2, state), reviews } });

  it("is verified when a reviewer's latest review approves", () => {
    expect(on([reviewOf("ann", "APPROVED")])).toEqual({
      state: "verified",
      detail: "`ann` approved pull request 2.",
      evidence,
    });
    expect(on([reviewOf("ann", "APPROVED")], "merged")?.state).toBe("verified");
  });

  it("fails when a reviewer's latest review asks for changes", () => {
    expect(on([reviewOf("ann", "CHANGES_REQUESTED")])).toEqual({
      state: "failed",
      detail: "`ann` asked for changes on pull request 2.",
      evidence,
    });
  });

  it("waits on the owner while the pull request is open with no approving review", () => {
    expect(on([])).toEqual({ state: "waiting", detail: "Pull request 2 is open with no approving review.", evidence });
  });

  it("goes by each reviewer's latest review", () => {
    expect(on([reviewOf("ann", "APPROVED"), reviewOf("ann", "CHANGES_REQUESTED")])?.state).toBe("failed");
    expect(on([reviewOf("ann", "CHANGES_REQUESTED"), reviewOf("ann", "APPROVED")])?.state).toBe("verified");
  });

  it("takes a dismissed review as its reviewer having no say, and never as an earlier approval come back", () => {
    // Approved, then asked for changes, then that review was dismissed: nobody approves now.
    const withdrawn = [reviewOf("ann", "APPROVED"), reviewOf("ann", "CHANGES_REQUESTED"), reviewOf("ann", "DISMISSED")];
    expect(latestReviews(withdrawn).size).toBe(0);
    expect(on(withdrawn)?.state).toBe("waiting");
    // A dismissed request for changes no longer fails the stage, and a later approval counts.
    expect(on([reviewOf("ann", "CHANGES_REQUESTED"), reviewOf("ann", "DISMISSED")])?.state).toBe("waiting");
    expect(on([reviewOf("ann", "DISMISSED"), reviewOf("ann", "APPROVED")])?.state).toBe("verified");
    // One reviewer's dismissed review leaves another's approval standing.
    expect(on([reviewOf("bob", "APPROVED"), reviewOf("ann", "DISMISSED")])?.state).toBe("verified");
  });

  it("ignores comment-only and dismissed reviews", () => {
    expect(on([reviewOf("ann", "COMMENTED"), reviewOf("bob", "DISMISSED")])?.state).toBe("waiting");
    // A comment after an approval does not take the approval back.
    expect(on([reviewOf("ann", "APPROVED"), reviewOf("ann", "COMMENTED")])?.state).toBe("verified");
    expect(
      latestReviews([reviewOf("ann", "APPROVED"), reviewOf("ann", "COMMENTED"), reviewOf("bob", "PENDING")]),
    ).toEqual(new Map([["ann", "APPROVED"]]));
  });

  it("fails when two reviewers disagree", () => {
    const split = on([reviewOf("ann", "APPROVED"), reviewOf("bob", "CHANGES_REQUESTED")]);
    expect(split).toMatchObject({ state: "failed", detail: "`bob` asked for changes on pull request 2." });
    expect(on([reviewOf("ann", "APPROVED"), reviewOf("bob", "APPROVED")])).toMatchObject({
      detail: "`ann` and `bob` approved pull request 2.",
    });
  });

  it("is silent with no pull request", () => {
    expect(verdict(6)).toEqual({ state: null, clause: "there is no pull request from `alpha`", evidence: null });
  });

  it("is silent about a pull request that was merged or closed with no approving review", () => {
    expect(on([], "merged")).toEqual({
      state: null,
      clause: "pull request 2 was merged with no approving review",
      evidence,
    });
    expect(on([], "closed")).toMatchObject({
      state: null,
      clause: "pull request 2 was closed with no approving review",
    });
  });
});

describe("7 Close loop", () => {
  const lessons = { label: "docs/LESSONS.md", url: `${R}/blob/main/docs/LESSONS.md` };
  const on = (misses: Miss[], pulls: ProjectFacts["pulls"] = {}) => verdict(7, { facts: { pulls }, input: { misses } });

  it("is silent with no miss, and points at the lessons log when the project names one", () => {
    expect(on([])).toEqual({ state: null, clause: "no miss is logged for this feature", evidence: lessons });
    const unnamed = verdict(7, { input: { project: project({ lessonsFile: null }) } });
    expect(unnamed).toMatchObject({ state: null, evidence: null });
  });

  it("is verified when every miss names a merged pull request", () => {
    expect(on([miss(4)], { 4: "merged" })).toEqual({
      state: "verified",
      detail: "The miss names a merged pull request.",
      evidence: lessons,
    });
    expect(on([miss(4, "a"), miss(7, "b")], { 4: "merged", 7: "merged" })).toMatchObject({
      state: "verified",
      detail: "All 2 misses name a merged pull request.",
    });
  });

  it("waits on the owner when a miss has no pull request, or an open one", () => {
    expect(on([miss(null)])).toEqual({
      state: "waiting",
      detail: "1 of 1 miss has no merged pull request yet.",
      evidence: lessons,
    });
    expect(on([miss(4), miss(5)], { 4: "merged", 5: "open" })).toMatchObject({
      state: "waiting",
      detail: "1 of 2 misses has no merged pull request yet.",
    });
    expect(on([miss(null, "a"), miss(5, "b")], { 5: "open" })).toMatchObject({
      detail: "2 of 2 misses have no merged pull request yet.",
    });
  });

  it("fails when a miss's pull request was closed without merging, or is not on GitHub", () => {
    expect(on([miss(4), miss(6)], { 4: "merged", 6: "closed" })).toMatchObject({
      state: "failed",
      detail: "A miss names a pull request that cannot close it: pull request 6 was closed without merging.",
    });
    expect(on([miss(99)], { 99: "missing" })).toMatchObject({
      state: "failed",
      detail: "A miss names a pull request that cannot close it: pull request 99 is not on GitHub.",
    });
    // A failed miss is not hidden by one that only waits.
    expect(on([miss(null), miss(6)], { 6: "closed" })?.state).toBe("failed");
  });

  it("says nothing about a miss whose pull request the read did not cover", () => {
    expect(on([miss(4), miss(12)], { 4: "merged" })).toBeNull();
  });
});

describe("8 Maintain", () => {
  const on = (upkeep: Run[] | null, days = 8) => verdict(8, { facts: { upkeep }, input: { upkeepMaxAgeDays: days } });
  const evidence = { label: "The last scheduled run", url: `${R}/actions/runs/800` };

  it("is verified when the last scheduled run succeeded within the days allowed", () => {
    expect(on([run(2)])).toEqual({
      state: "verified",
      detail: "The last scheduled run of `.github/workflows/upkeep.yml` succeeded 2 days ago.",
      evidence,
    });
  });

  it("is verified for a run exactly as old as allowed, and fails for one a moment older", () => {
    expect(on([run(8)])?.state).toBe("verified");
    const older: Run = { ...run(8), startedAt: new Date(daysAgo(8).getTime() - 1).toISOString() };
    expect(on([older])?.state).toBe("failed");
  });

  it("fails when the last run is older than allowed", () => {
    expect(on([run(20)])).toEqual({
      state: "failed",
      detail: "The last scheduled run of `.github/workflows/upkeep.yml` was 20 days ago, more than the 8 days allowed.",
      evidence,
    });
    expect(on([run(2)], 1)).toMatchObject({ state: "failed" });
    expect(on([run(2)], 1)?.state === "failed" && on([run(2)], 1)).toMatchObject({
      detail: expect.stringContaining("the 1 day allowed"),
    });
  });

  it("fails when the last run did not succeed", () => {
    expect(on([run(1, "failure")])).toMatchObject({
      state: "failed",
      detail: "The last scheduled run of `.github/workflows/upkeep.yml`, 1 day ago, did not succeed (failure).",
    });
    expect(on([run(1, "timed_out")])).toMatchObject({ detail: expect.stringContaining("(timed out)") });
  });

  it("goes by the last run that finished, not one still under way", () => {
    expect(on([run(0, null, "in_progress"), run(7)])?.state).toBe("verified");
    expect(on([run(0, null, "in_progress"), run(1, "failure"), run(2)])?.state).toBe("failed");
  });

  it("is silent for a workflow that never ran", () => {
    expect(on([])).toEqual({
      state: null,
      clause: "`.github/workflows/upkeep.yml` has no finished scheduled run",
      evidence: null,
    });
    expect(on([run(0, null, "queued")])).toMatchObject({ state: null });
  });

  it("is silent when GitHub has no such workflow", () => {
    expect(on(null)).toEqual({
      state: null,
      clause: "`.github/workflows/upkeep.yml` is not a workflow on GitHub",
      evidence: null,
    });
  });

  it("is silent when the project names no upkeep workflow", () => {
    const none = verdict(8, { facts: { upkeep: [run(2)] }, input: { project: project({ upkeepWorkflow: null }) } });
    expect(none).toEqual({ state: null, clause: "the project names no upkeep workflow", evidence: null });
  });
});

describe("a feature the facts do not cover", () => {
  it("has no verdict on its own stages, and still has the project's", () => {
    const uncovered = { facts: { features: {} } };
    for (const stage of [1, 3, 4, 5, 6] as const) expect(verdict(stage, uncovered)).toBeNull();
    expect(verdict(2, uncovered)?.state).toBe("verified");
    expect(verdict(7, uncovered)?.state).toBeNull();
    expect(verdict(8, uncovered)?.state).toBeNull();
  });
});
