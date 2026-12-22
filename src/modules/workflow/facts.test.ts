import { describe, expect, it } from "vitest";
import { holdsMarker, readFacts } from "./facts";
import { failure, type Comparison } from "./github/client";
import { commitAt, fakeGitHub, pullOf } from "./github/test-kit";
import { feature, project } from "./test-kit";

const ahead = (n: number, latest = commitAt("tip", 9, "latest")): Comparison => ({
  status: "ahead",
  aheadBy: n,
  latest,
});
const count = (calls: { method: string }[]) =>
  calls.reduce<Record<string, number>>((all, call) => ({ ...all, [call.method]: (all[call.method] ?? 0) + 1 }), {});

describe("one read of a project", () => {
  it("makes four calls for the project and none for a feature it does not have", async () => {
    const { github, calls } = fakeGitHub({
      file: async (path) => (path === "CLAUDE.md" ? { text: null } : null),
      scheduledRuns: async () => [],
    });
    const facts = await readFacts(github, project(), [], []);
    expect(facts).toEqual({
      defaultBranch: "main",
      instructionFile: true,
      ciWorkflow: false,
      upkeep: [],
      features: {},
      pulls: {},
    });
    expect(count(calls)).toEqual({ repo: 1, file: 2, scheduledRuns: 1 });
    expect(calls.filter((c) => c.method === "file").map((c) => c.args)).toEqual([
      ["CLAUDE.md", "main", false],
      [".github/workflows/ci.yml", "main", false],
    ]);
  });

  it("asks nothing about an upkeep workflow the project does not name", async () => {
    const { github, calls } = fakeGitHub();
    const facts = await readFacts(github, project({ upkeepWorkflow: null }), [], []);
    expect(facts.upkeep).toBeNull();
    expect(count(calls)).toEqual({ repo: 1, file: 2 });
  });

  it("reads the files from the repository's own default branch", async () => {
    const { github, calls } = fakeGitHub({ repo: async () => ({ defaultBranch: "trunk" }) });
    await readFacts(github, project(), [feature("alpha")], []);
    expect(calls.filter((c) => c.method === "file").every((c) => c.args[1] === "trunk")).toBe(true);
    expect(calls.find((c) => c.method === "compare")?.args).toEqual(["trunk", "alpha"]);
  });
});

describe("one feature", () => {
  it("takes eight calls with an open pull request: its history is read from the pull request's head", async () => {
    const { github, calls } = fakeGitHub({
      pullOf: async () => pullOf(2),
      compare: async (base) => (base === "main" ? ahead(3) : { status: "ahead", aheadBy: 1, latest: null }),
      file: async () => ({ text: null }),
      firstCommit: async (path) => (path.startsWith("tests") ? commitAt("t1", 1) : commitAt("c1", 2)),
      checks: async () => [{ name: "test", status: "completed", conclusion: "success" }],
      reviews: async () => [{ reviewer: "ann", state: "APPROVED" }],
    });
    const facts = await readFacts(github, project({ upkeepWorkflow: null }), [feature("beta")], []);
    const featureCalls = calls.filter(
      (c) => !(c.method === "repo" || (c.method === "file" && c.args[0] !== "specs/beta.md")),
    );
    expect(count(featureCalls)).toEqual({ pullOf: 1, compare: 2, file: 1, firstCommit: 2, checks: 1, reviews: 1 });
    expect(calls.filter((c) => c.method === "firstCommit").map((c) => c.args)).toEqual([
      ["tests/beta", "head2"],
      ["src/beta", "head2"],
    ]);
    expect(calls.find((c) => c.method === "checks")?.args).toEqual(["head2"]);
    expect(calls.filter((c) => c.method === "compare").map((c) => c.args)).toEqual([
      ["main", "beta"],
      ["t1", "c1"],
    ]);
    expect(facts.features["f-beta"]).toEqual({
      spec: { found: true, marker: true },
      pull: pullOf(2),
      branch: { ahead: 3, latest: commitAt("tip", 9, "latest") },
      head: "head2",
      tests: commitAt("t1", 1),
      code: commitAt("c1", 2),
      order: "tests_first",
      checks: [{ name: "test", status: "completed", conclusion: "success" }],
      reviews: [{ reviewer: "ann", state: "APPROVED" }],
    });
    expect(facts.pulls).toEqual({ 2: "open" });
  });

  it("does not look for the branch of a merged pull request, which is usually deleted", async () => {
    const { github, calls } = fakeGitHub({ pullOf: async () => pullOf(1, "merged") });
    const facts = await readFacts(github, project(), [feature("alpha")], []);
    expect(calls.filter((c) => c.method === "compare")).toEqual([]);
    expect(facts.features["f-alpha"]).toMatchObject({ branch: null, head: "head1", pull: { state: "merged" } });
    expect(calls.find((c) => c.method === "firstCommit")?.args[1]).toBe("head1");
  });

  it("reads the branch, not a pull request that was closed without merging, while the branch is still there", async () => {
    const { github, calls } = fakeGitHub({
      pullOf: async () => pullOf(7, "closed"),
      compare: async () => ahead(5, commitAt("newtip", 12, "after the close")),
    });
    const facts = await readFacts(github, project(), [feature("gamma")], []);
    expect(facts.features["f-gamma"]).toMatchObject({ head: "newtip", pull: { number: 7, state: "closed" } });
    expect(calls.find((c) => c.method === "checks")?.args).toEqual(["newtip"]);
    expect(calls.filter((c) => c.method === "firstCommit").map((c) => c.args[1])).toEqual(["gamma", "gamma"]);
    // The pull request is still the one whose reviews are read.
    expect(calls.find((c) => c.method === "reviews")?.args).toEqual([7]);
  });

  it("reads a closed pull request's own head once its branch is gone", async () => {
    const { github, calls } = fakeGitHub({ pullOf: async () => pullOf(7, "closed") });
    const facts = await readFacts(github, project(), [feature("gamma")], []);
    expect(facts.features["f-gamma"]).toMatchObject({ head: "head7", branch: null });
    expect(calls.find((c) => c.method === "checks")?.args).toEqual(["head7"]);
  });

  it("reads a branch with no pull request from the branch, and checks its newest commit", async () => {
    const { github, calls } = fakeGitHub({ compare: async () => ahead(2, commitAt("tip", 9, "wip")) });
    const facts = await readFacts(github, project(), [feature("gamma")], []);
    expect(calls.filter((c) => c.method === "firstCommit").map((c) => c.args[1])).toEqual(["gamma", "gamma"]);
    expect(calls.find((c) => c.method === "checks")?.args).toEqual(["tip"]);
    expect(calls.filter((c) => c.method === "reviews")).toEqual([]);
    expect(facts.features["f-gamma"]).toMatchObject({ pull: null, head: "tip", reviews: null, checks: [] });
  });

  it("takes five calls for a feature with nothing on GitHub, and reads its history from the default branch", async () => {
    const { github, calls } = fakeGitHub();
    const facts = await readFacts(github, project({ upkeepWorkflow: null }), [feature("delta")], []);
    expect(count(calls)).toEqual({ repo: 1, file: 3, pullOf: 1, compare: 1, firstCommit: 2 });
    expect(calls.filter((c) => c.method === "firstCommit").map((c) => c.args[1])).toEqual(["main", "main"]);
    expect(facts.features["f-delta"]).toEqual({
      spec: { found: false, marker: true },
      pull: null,
      branch: null,
      head: null,
      tests: null,
      code: null,
      order: null,
      checks: null,
      reviews: null,
    });
  });

  it("has no commit to check on a branch that is not ahead", async () => {
    const { github, calls } = fakeGitHub({ compare: async () => ({ status: "identical", aheadBy: 0, latest: null }) });
    const facts = await readFacts(github, project(), [feature("fresh")], []);
    expect(facts.features["f-fresh"]).toMatchObject({ branch: { ahead: 0, latest: null }, head: null, checks: null });
    expect(calls.filter((c) => c.method === "checks")).toEqual([]);
  });

  it.each([
    ["ahead", "tests_first"],
    ["behind", "code_first"],
    ["identical", "same_commit"],
    ["diverged", "unrelated"],
  ] as const)("reads the order of the two first commits from a comparison that is %s", async (status, order) => {
    const { github } = fakeGitHub({
      firstCommit: async (path) => (path.startsWith("tests") ? commitAt("t1", 5) : commitAt("c1", 1)),
      compare: async (base) => (base === "t1" ? { status, aheadBy: 0, latest: null } : null),
    });
    const facts = await readFacts(github, project(), [feature("alpha")], []);
    // The dates say the implementation came first in every case; only the ancestry decides.
    expect(facts.features["f-alpha"]?.order).toBe(order);
  });

  it("needs no comparison when both sides start in one commit, and calls two strangers unrelated", async () => {
    const same = fakeGitHub({ firstCommit: async () => commitAt("one", 1) });
    const facts = await readFacts(same.github, project(), [feature("alpha")], []);
    expect(facts.features["f-alpha"]?.order).toBe("same_commit");
    expect(same.calls.filter((c) => c.method === "compare" && c.args[0] !== "main")).toEqual([]);

    const strangers = fakeGitHub({ firstCommit: async (path) => commitAt(path, 1) });
    expect((await readFacts(strangers.github, project(), [feature("alpha")], [])).features["f-alpha"]?.order).toBe(
      "unrelated",
    );
  });

  it("has no order with tests and no implementation, or the other way round", async () => {
    const testsOnly = fakeGitHub({
      firstCommit: async (path) => (path.startsWith("tests") ? commitAt("t1", 1) : null),
    });
    expect((await readFacts(testsOnly.github, project(), [feature("alpha")], [])).features["f-alpha"]).toMatchObject({
      tests: { sha: "t1" },
      code: null,
      order: null,
    });
    const codeOnly = fakeGitHub({ firstCommit: async (path) => (path.startsWith("src") ? commitAt("c1", 1) : null) });
    expect((await readFacts(codeOnly.github, project(), [feature("alpha")], [])).features["f-alpha"]).toMatchObject({
      tests: null,
      code: { sha: "c1" },
      order: null,
    });
  });

  it("takes the earliest first commit among several paths of one side: one more call for each further path", async () => {
    const first: Record<string, ReturnType<typeof commitAt>> = {
      "e2e/a.spec.ts": commitAt("t9", 9),
      "e2e/helpers.ts": commitAt("t2", 2),
      "src/x": commitAt("c5", 5),
      "src/y": commitAt("c3", 3),
    };
    const { github, calls } = fakeGitHub({
      firstCommit: async (path) => first[path] ?? null,
      compare: async (base) => (base === "main" ? null : { status: "ahead", aheadBy: 1, latest: null }),
    });
    const wide = feature("wide", {
      testPaths: ["e2e/a.spec.ts", "e2e/helpers.ts", "e2e/none.ts"],
      codePaths: ["src/x", "src/y"],
    });
    const facts = await readFacts(github, project(), [wide], []);
    expect(facts.features["f-wide"]).toMatchObject({ tests: { sha: "t2" }, code: { sha: "c3" }, order: "tests_first" });
    expect(calls.filter((c) => c.method === "firstCommit")).toHaveLength(5);
    expect(calls.filter((c) => c.method === "compare").at(-1)?.args).toEqual(["t2", "c3"]);
  });

  it("reads the commit's workflow runs when GitHub refuses its check runs", async () => {
    const { github, calls } = fakeGitHub({
      pullOf: async () => pullOf(2),
      checks: async () => "refused",
      runsOf: async () => [{ name: "CI", status: "completed", conclusion: "success" }],
    });
    const facts = await readFacts(github, project(), [feature("beta")], []);
    expect(facts.features["f-beta"]?.checks).toEqual([{ name: "CI", status: "completed", conclusion: "success" }]);
    expect(calls.find((c) => c.method === "runsOf")?.args).toEqual(["head2"]);
  });

  it("is refused the check runs once in a read, however many features it has", async () => {
    const { github, calls } = fakeGitHub({
      pullOf: async (branch) => pullOf(branch === "alpha" ? 1 : branch === "beta" ? 2 : 3),
      checks: async () => "refused",
      runsOf: async (sha) => [{ name: `CI of ${sha}`, status: "completed", conclusion: "success" }],
    });
    const facts = await readFacts(github, project(), [feature("alpha"), feature("beta"), feature("gamma")], []);
    expect(count(calls)).toMatchObject({ checks: 1, runsOf: 3 });
    expect(Object.values(facts.features).map((f) => f.checks?.[0]?.name)).toEqual([
      "CI of head1",
      "CI of head2",
      "CI of head3",
    ]);
  });

  it("reads each feature's check runs when GitHub allows them, and stops no feature for another's failure", async () => {
    const { github, calls } = fakeGitHub({ pullOf: async (branch) => pullOf(branch === "alpha" ? 1 : 2) });
    await readFacts(github, project(), [feature("alpha"), feature("beta")], []);
    expect(count(calls)).toMatchObject({ checks: 2 });
    expect(count(calls).runsOf).toBeUndefined();

    const failing = fakeGitHub({
      pullOf: async (branch) => pullOf(branch === "alpha" ? 1 : 2),
      checks: async () => {
        throw failure.rateLimited();
      },
    });
    await expect(readFacts(failing.github, project(), [feature("alpha"), feature("beta")], [])).rejects.toMatchObject({
      code: "rate_limited",
    });
  });

  it("asks for the spec's text only when a marker is set, and looks for it at the start of a line", async () => {
    const text = "# PRD\n\n## Addendum F — v1.6 Workflow tracker\n\nSee `## Addendum Z` for more.\n";
    const { github, calls } = fakeGitHub({ file: async (_path, _ref, withText) => ({ text: withText ? text : null }) });
    const facts = await readFacts(
      github,
      project(),
      [
        feature("plain"),
        feature("marked", { specPath: "docs/PRD.md", specMarker: "## Addendum F" }),
        feature("absent", { specPath: "docs/PRD.md", specMarker: "## Addendum Z" }),
      ],
      [],
    );
    expect(facts.features["f-plain"]?.spec).toEqual({ found: true, marker: true });
    expect(facts.features["f-marked"]?.spec).toEqual({ found: true, marker: true });
    expect(facts.features["f-absent"]?.spec).toEqual({ found: true, marker: false });
    // Two features share the file: its text is fetched once.
    expect(calls.filter((c) => c.method === "file" && c.args[2] === true).map((c) => c.args[0])).toEqual([
      "docs/PRD.md",
    ]);
  });

  it("asks the same question once in a read, however many features share a path", async () => {
    const { github, calls } = fakeGitHub({ firstCommit: async () => commitAt("one", 1) });
    const shared = { specPath: "docs/SPEC.md", testPaths: ["e2e/helpers.ts", "e2e/a.spec.ts"], codePaths: ["src/lib"] };
    await readFacts(
      github,
      project(),
      [feature("one", shared), feature("two", { ...shared, testPaths: ["e2e/helpers.ts"] })],
      [],
    );
    expect(calls.filter((c) => c.method === "file" && c.args[0] === "docs/SPEC.md")).toHaveLength(1);
    // Both features have no branch, so both histories are read from main: three paths, three calls.
    expect(
      calls
        .filter((c) => c.method === "firstCommit")
        .map((c) => c.args[0])
        .sort(),
    ).toEqual(["e2e/a.spec.ts", "e2e/helpers.ts", "src/lib"]);
  });

  it("knows a marker by the start of a line", () => {
    expect(holdsMarker("intro\n  ## Addendum F — title\r\nmore", "## Addendum F")).toBe(true);
    expect(holdsMarker("see ## Addendum F above", "## Addendum F")).toBe(false);
    expect(holdsMarker("## Addendum", "## Addendum F")).toBe(false);
    expect(holdsMarker(null, "## Addendum F")).toBe(false);
    expect(holdsMarker("", "x")).toBe(false);
  });
});

describe("the pull requests of the misses", () => {
  it("asks once for each number, and not at all for a feature's own pull request", async () => {
    const states = { 4: "merged", 5: "open", 6: "closed" } as const;
    const { github, calls } = fakeGitHub({
      pullOf: async () => pullOf(2),
      pull: async (number) => (number in states ? pullOf(number, states[number as 4 | 5 | 6]) : null),
    });
    const facts = await readFacts(github, project(), [feature("beta")], [4, 5, 4, 6, 99, 2]);
    expect(facts.pulls).toEqual({ 2: "open", 4: "merged", 5: "open", 6: "closed", 99: "missing" });
    expect(calls.filter((c) => c.method === "pull").map((c) => c.args[0])).toEqual([4, 5, 6, 99]);
  });
});

describe("a read that fails", () => {
  it.each([
    ["repo", failure.notFound("mock/elsewhere")],
    ["file", failure.tokenRejected()],
    ["pullOf", failure.rateLimited()],
    ["firstCommit", failure.unreachable()],
    ["checks", failure.unexpected("status 500")],
  ] as const)("fails as a whole when %s fails", async (method, error) => {
    const { github } = fakeGitHub({
      pullOf: async () => pullOf(2),
      [method]: async () => {
        throw error;
      },
    });
    await expect(readFacts(github, project(), [feature("alpha"), feature("beta")], [4])).rejects.toBe(error);
  });
});
