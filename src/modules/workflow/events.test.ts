import { describe, expect, it } from "vitest";
import {
  EVENT_BODY_MAX,
  eventBody,
  featureOfEvent,
  isAtOrUnder,
  placeEvent,
  readEvent,
  reportsOf,
  stageOfPath,
  type EventGroup,
} from "./events";

const project = {
  instructionFile: "CLAUDE.md",
  ciWorkflow: ".github/workflows/ci.yml",
  lessonsFile: "docs/LESSONS.md",
};
const alpha = {
  id: "a",
  branch: "alpha",
  specPath: "specs/alpha.md",
  testPaths: ["tests/alpha", "src/alpha/alpha.test.ts"],
  codePaths: ["src/alpha"],
};

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/workflow/events", { method: "POST", body, headers });

describe("the ingest body (W4)", () => {
  it("takes the four things an event carries, with the project's key", () => {
    const body = {
      project: "tracked",
      tool: "Write",
      branch: "alpha",
      path: "src/alpha/a.ts",
      stage: 4,
      at: "2026-01-02T03:04:05.000Z",
    };
    expect(eventBody.parse(body)).toEqual(body);
    expect(eventBody.parse({ project: "tracked", tool: "Bash" })).toEqual({ project: "tracked", tool: "Bash" });
    expect(eventBody.parse({ project: "t", tool: "Edit", branch: null, path: null, stage: null })).toMatchObject({
      branch: null,
      path: null,
      stage: null,
    });
    expect(eventBody.safeParse({ project: "t", tool: "Edit", at: "2026-01-02T03:04:05+02:00" }).success).toBe(true);
  });

  it.each([
    ["content", "secret"],
    ["tool_input", { file_path: "x", content: "secret" }],
    ["tool_response", { filePath: "x" }],
    ["command", "cat .env"],
    ["prompt", "the user's words"],
    ["session_id", "abc"],
    ["feature", "alpha"],
  ])("refuses a body with the field %s", (field, value) => {
    const parsed = eventBody.safeParse({ project: "tracked", tool: "Write", [field]: value });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toContain("no other field");
  });

  it.each<[unknown, string]>([
    [{ project: "tracked" }, "no tool"],
    [{ tool: "Edit" }, "no project"],
    [{ project: "tracked", tool: "" }, "an empty tool"],
    [{ project: "tracked", tool: "x".repeat(101) }, "a tool of 101 characters"],
    [{ project: "tracked", tool: "Edit", stage: 9 }, "stage 9"],
    [{ project: "tracked", tool: "Edit", stage: 0 }, "stage 0"],
    [{ project: "tracked", tool: "Edit", at: "yesterday" }, "a time that is not one"],
    [{ project: "tracked", tool: "Edit", at: 1767322245000 }, "a time as a number"],
    [{ project: "tracked", tool: "Edit", at: "0000-01-01T00:00:00Z" }, "the year 0, which the database does not have"],
    [{ project: "tracked", tool: "Edit", at: "1969-12-31T23:59:59Z" }, "a time before 1970"],
    [{ project: "tracked", tool: "Edit", at: "9999-12-31T23:59:59-14:00" }, "a time past the year 9999"],
    [{ project: "tra\u0000cked", tool: "Edit" }, "a project with a null character"],
    [{ project: "k".repeat(65), tool: "Edit" }, "a project of 65 characters"],
    [{ project: "tracked", tool: "Edit", path: "/abs/x.ts" }, "an absolute path"],
    [{ project: "tracked", tool: "Edit", path: "a/../b.ts" }, "a path with .."],
    [{ project: "tracked", tool: "Edit", path: "C:\\x.ts" }, "a Windows path"],
    [{ project: "tracked", tool: "Edit", branch: "b".repeat(256) }, "a branch of 256 characters"],
    [["tracked", "Edit"], "a list"],
    [null, "nothing"],
  ])("refuses %j: %s", (body) => expect(eventBody.safeParse(body).success).toBe(false));

  it("reads a request into an event", async () => {
    const read = await readEvent(post(JSON.stringify({ project: "tracked", tool: "Edit", path: "a.md" })));
    expect(read).toEqual({ ok: true, event: { project: "tracked", tool: "Edit", path: "a.md" } });
  });

  it("refuses a body over 4,096 bytes, by its declared length or by what arrives", async () => {
    const big = JSON.stringify({ project: "tracked", tool: "Edit", path: `${"a/".repeat(2490)}x.ts` });
    expect(Buffer.byteLength(big)).toBeGreaterThan(EVENT_BODY_MAX);
    expect(await readEvent(post(big, { "content-length": String(Buffer.byteLength(big)) }))).toMatchObject({
      ok: false,
      status: 413,
    });
    // No length declared: the body is counted as it is read.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 5; i++) controller.enqueue(new TextEncoder().encode("x".repeat(1000)));
        controller.close();
      },
    });
    const streamed = new Request("http://localhost/api/workflow/events", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(await readEvent(streamed)).toMatchObject({ ok: false, status: 413 });
    // Bytes are counted, not characters.
    const wide = JSON.stringify({ project: "tracked", tool: "é".repeat(2100) });
    expect(wide.length).toBeLessThan(EVENT_BODY_MAX);
    expect(await readEvent(post(wide))).toMatchObject({ ok: false, status: 413 });
  });

  it("takes a body of exactly 4,096 bytes as far as its size goes", async () => {
    const frame = JSON.stringify({ project: "tracked", tool: "Edit", path: "" });
    const exact = JSON.stringify({ project: "tracked", tool: "Edit", path: "a".repeat(EVENT_BODY_MAX - frame.length) });
    expect(Buffer.byteLength(exact)).toBe(EVENT_BODY_MAX);
    // Its path is over 300 characters, so it is refused as a body, not for its size.
    expect(await readEvent(post(exact))).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses what is not JSON, and an empty body", async () => {
    expect(await readEvent(post("tool=Edit"))).toMatchObject({ ok: false, status: 400 });
    expect(await readEvent(post(""))).toMatchObject({ ok: false, status: 400 });
  });
});

describe("the stage of a path (W6)", () => {
  it("goes rule by rule", () => {
    expect(stageOfPath("specs/alpha.md", project, alpha)).toBe(1);
    expect(stageOfPath("CLAUDE.md", project, alpha)).toBe(2);
    expect(stageOfPath(".github/workflows/ci.yml", project, alpha)).toBe(2);
    expect(stageOfPath("tests/alpha/export.test.ts", project, alpha)).toBe(3);
    expect(stageOfPath("tests/alpha", project, alpha)).toBe(3);
    expect(stageOfPath("src/alpha/index.ts", project, alpha)).toBe(4);
    expect(stageOfPath("docs/LESSONS.md", project, alpha)).toBe(7);
    expect(stageOfPath("README.md", project, alpha)).toBeNull();
  });

  it("calls a file under both a test path and an implementation path a test", () => {
    expect(stageOfPath("src/alpha/alpha.test.ts", project, alpha)).toBe(3);
  });

  it("does not put a path under one it only starts like", () => {
    expect(isAtOrUnder("src/alpha-two/a.ts", "src/alpha")).toBe(false);
    expect(isAtOrUnder("src/alpha", "src/alpha")).toBe(true);
    expect(isAtOrUnder("src/alpha/deep/a.ts", "src/alpha")).toBe(true);
    expect(stageOfPath("src/alpha-two/a.ts", project, alpha)).toBeNull();
    expect(stageOfPath("specs/alpha.md.bak", project, alpha)).toBeNull();
  });

  it("needs no feature for the project's own files", () => {
    expect(stageOfPath("CLAUDE.md", project, null)).toBe(2);
    expect(stageOfPath("docs/LESSONS.md", project, null)).toBe(7);
    expect(stageOfPath("specs/alpha.md", project, null)).toBeNull();
    expect(stageOfPath("src/alpha/index.ts", project, null)).toBeNull();
  });

  it("has no lessons rule for a project that names no lessons log", () => {
    expect(stageOfPath("docs/LESSONS.md", { ...project, lessonsFile: null }, alpha)).toBeNull();
  });

  it("puts the spec before the project's files when they are the same file", () => {
    expect(stageOfPath("CLAUDE.md", project, { ...alpha, specPath: "CLAUDE.md" })).toBe(1);
  });
});

describe("what an event stands for (W6)", () => {
  const beta = {
    id: "b",
    branch: "beta",
    specPath: "specs/beta.md",
    testPaths: ["tests/beta"],
    codePaths: ["src/beta"],
  };

  it("belongs to the feature whose branch it was on", () => {
    expect(featureOfEvent({ branch: "beta", path: "src/alpha/a.ts" }, project, [alpha, beta])).toBe(beta);
    expect(featureOfEvent({ branch: "main", path: "src/alpha/a.ts" }, project, [alpha, beta])).toBeNull();
    expect(featureOfEvent({ branch: null, path: "src/alpha/a.ts" }, project, [alpha, beta])).toBeNull();
  });

  it("takes the stage it was sent with over the one its file belongs to", () => {
    expect(placeEvent({ branch: "alpha", path: "src/alpha/a.ts", stage: 5 }, project, [alpha])).toEqual({
      feature: alpha,
      stage: 5,
    });
    expect(placeEvent({ branch: "alpha", path: null, stage: 5 }, project, [alpha]).stage).toBe(5);
  });

  it("gets its stage from its file otherwise, and none from a file that belongs nowhere", () => {
    expect(placeEvent({ branch: "alpha", path: "tests/alpha/a.test.ts", stage: null }, project, [alpha]).stage).toBe(3);
    expect(placeEvent({ branch: "alpha", path: "README.md", stage: null }, project, [alpha])).toEqual({
      feature: alpha,
      stage: null,
    });
    expect(placeEvent({ branch: "alpha", path: null, stage: null }, project, [alpha]).stage).toBeNull();
  });

  it("gives a project file its stage on any branch, with no feature", () => {
    expect(placeEvent({ branch: "main", path: "CLAUDE.md", stage: null }, project, [alpha])).toEqual({
      feature: null,
      stage: 2,
    });
    // Another feature's file on a branch that is no feature's stands for nothing.
    expect(placeEvent({ branch: "main", path: "src/alpha/a.ts", stage: null }, project, [alpha]).stage).toBeNull();
  });

  it("gives a shared branch's event to the feature whose files hold the path", () => {
    const one = { ...alpha, id: "one", branch: "v2" };
    const two = { ...beta, id: "two", branch: "v2" };
    expect(featureOfEvent({ branch: "v2", path: "src/beta/b.ts" }, project, [one, two])).toBe(two);
    expect(featureOfEvent({ branch: "v2", path: "README.md" }, project, [one, two])).toBe(one);
    expect(featureOfEvent({ branch: "v2", path: null }, project, [one, two])).toBe(one);
  });

  it("counts the reports of each stage of each feature, with the latest time", () => {
    const early = new Date("2026-12-01T10:00:00Z");
    const late = new Date("2026-12-01T11:00:00Z");
    const groups: EventGroup[] = [
      { branch: "alpha", path: "src/alpha/a.ts", stage: null, count: 3, last: early },
      { branch: "alpha", path: "src/alpha/b.ts", stage: null, count: 2, last: late },
      { branch: "alpha", path: null, stage: 5, count: 1, last: early },
      { branch: "alpha", path: "README.md", stage: null, count: 9, last: late },
      { branch: "main", path: "CLAUDE.md", stage: null, count: 4, last: late },
      { branch: "beta", path: "specs/beta.md", stage: null, count: 1, last: late },
    ];
    const reports = reportsOf(groups, project, [alpha, beta]);
    expect([...(reports.get("a") ?? [])]).toEqual([
      [4, { count: 5, last: late }],
      [5, { count: 1, last: early }],
    ]);
    expect([...(reports.get("b") ?? [])]).toEqual([[1, { count: 1, last: late }]]);
  });

  it("counts a shared branch's event for every feature on it, each by its own paths", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    const one = { ...alpha, id: "one", branch: "v2" };
    const two = { ...beta, id: "two", branch: "v2" };
    const groups: EventGroup[] = [
      { branch: "v2", path: null, stage: 5, count: 2, last: at },
      { branch: "v2", path: "CLAUDE.md", stage: null, count: 1, last: at },
      { branch: "v2", path: "docs/LESSONS.md", stage: null, count: 1, last: at },
      { branch: "v2", path: "src/beta/b.ts", stage: null, count: 3, last: at },
      { branch: "v2", path: "README.md", stage: null, count: 7, last: at },
    ];
    const reports = reportsOf(groups, project, [one, two]);
    // The test run and the project's files happened on the branch of both.
    expect([...(reports.get("one") ?? []).keys()].sort()).toEqual([2, 5, 7]);
    // A file of one feature is that feature's alone.
    expect([...(reports.get("two") ?? []).keys()].sort()).toEqual([2, 4, 5, 7]);
    expect(reports.get("two")?.get(4)).toEqual({ count: 3, last: at });
    expect(reports.get("one")?.get(5)).toEqual({ count: 2, last: at });
  });

  it("shows a feature's earlier events once the feature is added", () => {
    const groups: EventGroup[] = [{ branch: "later", path: "src/later/a.ts", stage: null, count: 1, last: new Date() }];
    expect(reportsOf(groups, project, [alpha]).size).toBe(0);
    const later = {
      id: "l",
      branch: "later",
      specPath: "specs/later.md",
      testPaths: ["tests/later"],
      codePaths: ["src/later"],
    };
    expect(reportsOf(groups, project, [alpha, later]).get("l")?.has(4)).toBe(true);
  });
});
