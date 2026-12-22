import { afterEach, describe, expect, it } from "vitest";
import { readFacts } from "../facts";
import { feature, project } from "../test-kit";
import { GITHUB_SCRIPTS, callsMade, mockSource, pickScript, resetMock, scriptRequest } from "./mock";

afterEach(resetMock);

const sha = (short: string) => short.padEnd(40, "0");
const tracked = () => mockSource.client("mock/tracked");
const read = (keys: string[], misses: number[] = []) =>
  readFacts(
    tracked(),
    project(),
    keys.map((key) => feature(key)),
    misses,
  );

describe("the fake GitHub (docs/E2E_TESTS.md §9.4)", () => {
  it("has the repository mock/tracked in its default script, with features in every state", async () => {
    const facts = await read(["alpha", "beta", "gamma", "delta"], [4, 5, 6, 99]);
    expect(facts).toMatchObject({ defaultBranch: "main", instructionFile: true, ciWorkflow: true });
    expect(facts.upkeep).toHaveLength(1);
    expect(facts.features["f-alpha"]).toMatchObject({
      spec: { found: true },
      pull: { number: 1, state: "merged", headSha: sha("a9") },
      branch: null,
      order: "tests_first",
      reviews: [{ state: "APPROVED" }],
    });
    expect(facts.features["f-beta"]).toMatchObject({
      pull: { number: 2, state: "open" },
      branch: { ahead: 3, latest: { sha: sha("b9"), subject: "stage 4: beta build" } },
      head: sha("b9"),
      order: "tests_first",
      reviews: [],
    });
    expect(facts.features["f-gamma"]).toMatchObject({
      spec: { found: false },
      pull: { number: 3, state: "open" },
      branch: { ahead: 2, latest: { subject: "wip" } },
      tests: { sha: sha("c2") },
      code: { sha: sha("c1") },
      order: "code_first",
      checks: [
        { name: "test", conclusion: "failure" },
        { name: "lint", conclusion: "success" },
      ],
      reviews: [{ state: "CHANGES_REQUESTED" }],
    });
    expect(facts.features["f-delta"]).toMatchObject({
      spec: { found: false },
      pull: null,
      branch: null,
      head: null,
      tests: null,
      code: null,
    });
    expect(facts.pulls).toMatchObject({ 4: "merged", 5: "open", 6: "closed", 99: "missing" });
  });

  it("counts every call by its kind: 19 for alpha and beta", async () => {
    await read(["alpha", "beta"]);
    expect(callsMade()).toEqual({
      total: 19,
      repo: 1,
      file: 4,
      commits: 4,
      compare: 3,
      pulls: 2,
      pull: 0,
      checks: 2,
      reviews: 2,
      runs: 1,
    });
    await read([], [4]);
    expect(callsMade()).toMatchObject({ total: 24, pull: 1 });
  });

  it("does not have any other repository", async () => {
    await expect(readFacts(mockSource.client("mock/elsewhere"), project(), [], [])).rejects.toMatchObject({
      code: "not_found",
    });
    expect(callsMade().total).toBe(1);
  });

  it.each([
    ["token-rejected", "token_rejected"],
    ["rate-limited", "rate_limited"],
    ["unreachable", "unreachable"],
  ] as const)("fails every call in the script %s, and still counts it", async (script, code) => {
    pickScript(script);
    await expect(read(["alpha"])).rejects.toMatchObject({ code });
    expect(callsMade()).toMatchObject({ total: 1, repo: 1 });
  });

  it("has no token in the script no-token, and one in every other", () => {
    for (const script of GITHUB_SCRIPTS) {
      pickScript(script);
      expect(mockSource.hasToken(), script).toBe(script !== "no-token");
    }
  });

  it("moves on: pull request 2 is approved and pull request 5 is merged", async () => {
    pickScript("moved-on");
    const facts = await read(["beta"], [5]);
    expect(facts.features["f-beta"]?.reviews).toEqual([{ reviewer: "reviewer", state: "APPROVED" }]);
    expect(facts.pulls[5]).toBe("merged");
  });

  it("has the check test still in progress on b9 in the script checks-running", async () => {
    pickScript("checks-running");
    const facts = await read(["alpha", "beta"]);
    expect(facts.features["f-beta"]?.checks).toEqual([
      { name: "test", status: "in_progress", conclusion: null },
      { name: "lint", status: "completed", conclusion: "success" },
    ]);
    expect(facts.features["f-alpha"]?.checks?.every((check) => check.conclusion === "success")).toBe(true);
  });

  it("has an upkeep run 2 days old, or 20 in the script upkeep-stale", async () => {
    // The read comes first: with the clock read first, a millisecond passing before the fake
    // dated its run made the run 1.99 days old, and the test failed once in a full run.
    const days = async () => {
      const startedAt = Date.parse((await read([])).upkeep?.[0]?.startedAt ?? "");
      return (Date.now() - startedAt) / 86_400_000;
    };
    expect(Math.floor(await days())).toBe(2);
    pickScript("upkeep-stale");
    expect(Math.floor(await days())).toBe(20);
  });

  it("keeps the counters when a script is picked, and sets them to zero on a reset", async () => {
    await read([]);
    pickScript("moved-on");
    expect(callsMade().total).toBe(4);
    resetMock();
    expect(callsMade().total).toBe(0);
    expect(mockSource.hasToken()).toBe(true);
  });

  it("knows its script names", () => {
    expect(scriptRequest.safeParse({ script: "moved-on" }).success).toBe(true);
    expect(scriptRequest.safeParse({ script: "nope" }).success).toBe(false);
    expect(scriptRequest.safeParse(null).success).toBe(false);
  });
});
