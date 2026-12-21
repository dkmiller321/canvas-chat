import { describe, expect, it } from "vitest";
import {
  featureChange,
  featureRequest,
  missChange,
  missRequest,
  pathProblem,
  problemOf,
  projectChange,
  projectRequest,
} from "./convention";
import { featureDefaults, keyFromRepo } from "./defaults";

describe("a path inside a repository", () => {
  it.each(["CLAUDE.md", "specs/csv-export.md", ".github/workflows/ci.yml", "src/app/(app)/workflow", "a b/c d.ts"])(
    "takes %s",
    (path) => expect(pathProblem(path)).toBeNull(),
  );

  it.each([
    ["", "empty"],
    ["/etc/passwd", "absolute"],
    ["../secrets.md", "above the repository"],
    ["a/../b.ts", "a .. part"],
    ["a//b.ts", "an empty part"],
    ["tests/", "a slash at the end"],
    ["C:\\specs\\x.md", "a Windows path"],
    ["C:/specs/x.md", "a drive letter"],
    ["src\\a.ts", "a backslash"],
    ["a\0b", "a null character"],
    ["a".repeat(301), "over 300 characters"],
  ])("refuses %j: %s", (path) => expect(pathProblem(path)).toEqual(expect.any(String)));

  it("takes a path of exactly 300 characters", () => {
    expect(pathProblem("a".repeat(300))).toBeNull();
  });
});

describe("a project", () => {
  it("defaults its files, and leaves the key to be made from the repository", () => {
    expect(projectRequest.parse({ name: " Tracked ", repo: "mock/tracked" })).toEqual({
      name: "Tracked",
      repo: "mock/tracked",
      instructionFile: "CLAUDE.md",
      ciWorkflow: ".github/workflows/ci.yml",
      upkeepWorkflow: null,
      lessonsFile: null,
    });
  });

  it("makes a key from the repository's name", () => {
    expect(keyFromRepo("mock/tracked")).toBe("tracked");
    expect(keyFromRepo("dkmiller321/canvas-chat")).toBe("canvas-chat");
    expect(keyFromRepo("Owner/My_Repo.JS")).toBe("my-repo.js");
    expect(keyFromRepo("o/.github")).toBe("github");
    expect(keyFromRepo("o/___")).toBe("project");
    expect(keyFromRepo(`o/${"x".repeat(100)}`)).toHaveLength(64);
  });

  it.each<[unknown, string]>([
    [{ repo: "mock/tracked" }, "no name"],
    [{ name: "   ", repo: "mock/tracked" }, "a name of spaces"],
    [{ name: "X", repo: "not a repo" }, "not a repository"],
    [{ name: "X", repo: "https://github.com/mock/tracked" }, "a URL"],
    [{ name: "X", repo: "mock/tracked/extra" }, "three parts"],
    [{ name: "X", repo: "mock/.." }, "a name of two dots"],
    [{ name: "X", repo: "mock/." }, "a name of one dot"],
    [{ name: "X", repo: "mock/tracked", key: "Has Spaces" }, "a bad key"],
    [{ name: "X", repo: "mock/tracked", key: "-leading" }, "a key that starts with a hyphen"],
    [{ name: "X", repo: "mock/tracked", key: "k".repeat(65) }, "a key of 65 characters"],
    [{ name: "X", repo: "mock/tracked", instructionFile: "/CLAUDE.md" }, "an absolute file"],
    [{ name: "X", repo: "mock/tracked", lessonsFile: "docs\\LESSONS.md" }, "a backslash"],
    ["a string", "not an object"],
    [null, "nothing"],
  ])("refuses %j: %s", (body) => {
    const parsed = projectRequest.safeParse(body);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(problemOf(parsed.error)).toMatch(/\.$/);
  });

  it("changes any setting but the key", () => {
    expect(
      projectChange.parse({ name: "New", upkeepWorkflow: ".github/workflows/upkeep.yml", lessonsFile: null }),
    ).toEqual({
      name: "New",
      upkeepWorkflow: ".github/workflows/upkeep.yml",
      lessonsFile: null,
    });
    expect(projectChange.parse({})).toEqual({});
    expect(projectChange.safeParse({ key: "other" }).success).toBe(false);
    expect(projectChange.safeParse({ repo: "nope" }).success).toBe(false);
  });
});

describe("a feature", () => {
  it("names everything from its key until each part is set", () => {
    expect(featureDefaults("csv-export")).toEqual({
      title: "csv-export",
      specPath: "specs/csv-export.md",
      specMarker: null,
      testPaths: ["tests/csv-export"],
      codePaths: ["src/csv-export"],
      branch: "csv-export",
    });
    expect(featureRequest.parse({ key: "csv-export" })).toEqual({ key: "csv-export" });
  });

  it("can describe this repository", () => {
    const own = {
      key: "v1.6-workflow",
      title: "Workflow tracker",
      specPath: "docs/PRD.md",
      specMarker: "## Addendum F",
      testPaths: ["e2e/stage26.spec.ts", "e2e/stage27.spec.ts", "e2e/workflow-helpers.ts"],
      codePaths: ["src/modules/workflow", "src/app/(app)/workflow", "src/app/api/workflow"],
      branch: "v1.6-workflow",
    };
    expect(featureRequest.parse(own)).toEqual(own);
  });

  it.each<[unknown, string]>([
    [{ key: "Bad Key" }, "a bad key"],
    [{}, "no key"],
    [{ key: "k", testPaths: ["a", "b", "c", "d", "e", "f"] }, "six test paths"],
    [{ key: "k", codePaths: [] }, "no implementation path"],
    [{ key: "k", specPath: "/etc/passwd" }, "an absolute spec"],
    [{ key: "k", specPath: "../secrets.md" }, "a spec above the repository"],
    [{ key: "k", specPath: "C:\\specs\\x.md" }, "a Windows path"],
    [{ key: "k", testPaths: ["tests/k", "a/../b"] }, "one bad path among good ones"],
    [{ key: "k", branch: "has space" }, "a branch with a space"],
    [{ key: "k", branch: "" }, "an empty branch"],
    [{ key: "k", title: "" }, "an empty title"],
    [{ key: "k", specMarker: "   " }, "a marker of spaces"],
  ])("refuses %j: %s", (body) => expect(featureRequest.safeParse(body).success).toBe(false));

  it("takes five paths, and a branch with a slash", () => {
    const body = { key: "k", testPaths: ["a", "b", "c", "d", "e"], branch: "feature/csv" };
    expect(featureRequest.parse(body)).toEqual(body);
  });

  it("changes any field but the key", () => {
    expect(featureChange.parse({ title: "CSV export", branch: "feature/csv", specMarker: null })).toEqual({
      title: "CSV export",
      branch: "feature/csv",
      specMarker: null,
    });
    expect(featureChange.safeParse({ key: "other" }).success).toBe(false);
    expect(featureChange.safeParse({ testPaths: [] }).success).toBe(false);
  });
});

describe("a miss", () => {
  it("trims what was missed, and may come without its pull request", () => {
    expect(missRequest.parse({ what: "  The export dropped the header row  ", stage: 5, fix: "test" })).toEqual({
      what: "The export dropped the header row",
      stage: 5,
      fix: "test",
      pr: null,
    });
    expect(missRequest.parse({ what: "x", stage: 8, fix: "rule", pr: 12 }).pr).toBe(12);
  });

  it.each<[unknown, string]>([
    [{ what: "x", stage: 0, fix: "rule" }, "stage 0"],
    [{ what: "x", stage: 9, fix: "rule" }, "stage 9"],
    [{ what: "x", stage: 2.5, fix: "rule" }, "half a stage"],
    [{ what: "x", stage: "5", fix: "rule" }, "a stage as text"],
    [{ what: "x", stage: 5, fix: "other" }, "an unknown fix"],
    [{ what: "   ", stage: 5, fix: "rule" }, "spaces only"],
    [{ what: "x".repeat(501), stage: 5, fix: "rule" }, "501 characters"],
    [{ what: "x", stage: 5, fix: "rule", pr: 0 }, "pull request 0"],
    [{ what: "x", stage: 5, fix: "rule", pr: -1 }, "a negative pull request"],
    [{ what: "x", stage: 5, fix: "rule", pr: 1.5 }, "half a pull request"],
    [{ what: "x", stage: 5, fix: "rule", pr: "12" }, "a pull request as text"],
  ])("refuses %j: %s", (body) => expect(missRequest.safeParse(body).success).toBe(false));

  it("takes 500 characters", () => {
    expect(missRequest.safeParse({ what: "x".repeat(500), stage: 1, fix: "test" }).success).toBe(true);
  });

  it("can be given its pull request later, or lose it", () => {
    expect(missChange.parse({ pr: 12 })).toEqual({ pr: 12 });
    expect(missChange.parse({ pr: null })).toEqual({ pr: null });
    expect(missChange.safeParse({}).success).toBe(false);
    expect(missChange.safeParse({ pr: 0 }).success).toBe(false);
  });
});

describe("a feature's branch", () => {
  it.each(["csv-export", "feature/csv", "v1.6-workflow", "release/1.2.x", "a.b/c_d"])("takes %j", (branch) => {
    expect(featureRequest.safeParse({ key: "k", branch }).success).toBe(true);
  });

  it.each([
    ["a/../../../../user", "two dots that would leave the repository in an address"],
    ["..", "two dots alone"],
    ["a..b", "two dots in a row"],
    [".hidden", "a name that starts with a dot"],
    ["a/.b", "a part that starts with a dot"],
    ["a//b", "an empty part"],
    ["/a", "a leading slash"],
    ["a/", "a trailing slash"],
    ["release.", "a name that ends with a dot"],
    ["has space", "a space"],
    ["a:b", "a colon"],
  ])("refuses %j: %s", (branch) => {
    expect(featureRequest.safeParse({ key: "k", branch }).success).toBe(false);
  });
});
