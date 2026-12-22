import { describe, expect, it } from "vitest";
import { ACTIVE_MS, buildBoard, listedEvents, type BoardInput, type StoredEvent, type StoredMiss } from "./board";
import type { EventGroup } from "./events";
import { pullOf } from "./github/test-kit";
import type { Facts } from "./keep";
import { NOW, factsOf, feature, minutesAgo, project } from "./test-kit";

let nextId = 1;
const event = (over: Partial<StoredEvent> = {}): StoredEvent => ({
  id: nextId++,
  tool: "Edit",
  path: "src/alpha/a.ts",
  branch: "alpha",
  stage: null,
  at: minutesAgo(1),
  receivedAt: minutesAgo(1),
  ...over,
});
const group = (over: Partial<EventGroup> = {}): EventGroup => ({
  branch: "alpha",
  path: "src/alpha/a.ts",
  stage: null,
  count: 1,
  last: minutesAgo(1),
  ...over,
});
const miss = (over: Partial<StoredMiss> = {}): StoredMiss => ({
  id: "m1",
  featureId: "f-alpha",
  what: "Something got through",
  stage: 5,
  fix: "rule",
  pr: null,
  ...over,
});
const input = (over: Partial<BoardInput> = {}): BoardInput => ({
  project: project(),
  features: [feature("alpha"), feature("beta")],
  groups: [],
  recent: [],
  misses: [],
  github: { status: "setup" },
  upkeepMaxAgeDays: 8,
  now: NOW,
  ...over,
});

describe("the board without GitHub's facts", () => {
  it("lists the features in the order given, each in Specify with nothing known", () => {
    const board = buildBoard(input());
    expect(board.project).toMatchObject({ key: "tracked", repo: "mock/tracked", defaultBranch: null });
    expect(board.github).toEqual({ status: "setup" });
    expect(board.features.map((f) => f.key)).toEqual(["alpha", "beta"]);
    for (const f of board.features) {
      expect(f).toMatchObject({
        currentStage: 1,
        merged: false,
        pr: null,
        attention: { failed: 0, waiting: 0 },
        misses: [],
      });
      expect(f.stages).toHaveLength(8);
    }
    expect(board.live).toEqual({ active: false, last: null, recent: [] });
    expect(board.metrics).toMatchObject({ misses: 0, closed: null, rules: null, tests: null, mostMissed: null });
  });

  it("moves a card with its events, and keeps the other feature where it was", () => {
    const board = buildBoard(input({ groups: [group(), group({ path: null, stage: 5 })] }));
    expect(board.features[0]).toMatchObject({ key: "alpha", currentStage: 5 });
    expect(board.features[0]?.stages.map((s) => s.state)).toEqual([
      "not_started",
      "not_started",
      "not_started",
      "reported",
      "reported",
      "not_started",
      "not_started",
      "not_started",
    ]);
    expect(board.features[1]).toMatchObject({ key: "beta", currentStage: 1 });
  });

  it("shows a miss as open without a pull request, and as unknown with one", () => {
    const board = buildBoard(
      input({
        misses: [miss(), miss({ id: "m2", pr: 12 }), miss({ id: "m3", featureId: "f-beta", pr: 13, stage: 3 })],
      }),
    );
    expect(board.features[0]?.misses).toEqual([
      { id: "m1", what: "Something got through", stage: 5, fix: "rule", pr: null, state: "open", url: null },
      {
        id: "m2",
        what: "Something got through",
        stage: 5,
        fix: "rule",
        pr: 12,
        state: "unknown",
        url: "https://github.com/mock/tracked/pull/12",
      },
    ]);
    expect(board.features[0]).toMatchObject({ currentStage: 1, attention: { failed: 0, waiting: 1 } });
    expect(board.features[0]?.stages[6]?.state).toBe("waiting");
    expect(board.features[1]?.stages[6]?.state).toBe("reported");
    expect(board.metrics).toMatchObject({ misses: 3, closed: null, mostMissed: 5 });
  });
});

describe("the board with GitHub's facts", () => {
  const readAt = minutesAgo(1);
  const read = (...args: Parameters<typeof factsOf>): Facts => ({ status: "ok", readAt, facts: factsOf(...args) });

  it("says when the facts were read, and names the default branch", () => {
    const board = buildBoard(input({ github: read({}, { defaultBranch: "trunk" }) }));
    expect(board.github).toEqual({ status: "ok", readAt: readAt.toISOString() });
    expect(board.project.defaultBranch).toBe("trunk");
    expect(board.metrics).toMatchObject({ misses: 0, closed: 0, rules: 0, tests: 0 });
  });

  it("shows a feature's pull request, and puts a merged feature in Maintain", () => {
    const board = buildBoard(
      input({
        github: read({
          "f-alpha": { spec: { found: true, marker: true }, pull: pullOf(1, "merged") },
          "f-beta": { pull: pullOf(2), reviews: [] },
        }),
      }),
    );
    expect(board.features[0]).toMatchObject({
      merged: true,
      pr: { number: 1, state: "merged", url: "https://github.com/mock/tracked/pull/1" },
      currentStage: 8,
    });
    expect(board.features[0]?.stages[0]?.state).toBe("verified");
    expect(board.features[1]).toMatchObject({
      merged: false,
      pr: { number: 2, state: "open", url: "https://github.com/mock/tracked/pull/2" },
      currentStage: 6,
      attention: { failed: 0, waiting: 1 },
    });
  });

  it("closes a miss on a merged pull request only, and counts the closed ones by their fix", () => {
    const board = buildBoard(
      input({
        github: read({}, { pulls: { 4: "merged", 5: "open", 6: "closed", 99: "missing" } }),
        misses: [
          miss({ id: "a", pr: 4, fix: "rule" }),
          miss({ id: "b", pr: 5, fix: "test" }),
          miss({ id: "c", pr: 6 }),
          miss({ id: "d", pr: 99 }),
          miss({ id: "e", pr: null }),
          miss({ id: "f", featureId: "f-beta", pr: 4, fix: "test" }),
        ],
      }),
    );
    expect(board.features[0]?.misses.map((m) => m.state)).toEqual(["closed", "open", "open", "open", "open"]);
    expect(board.features[1]?.misses.map((m) => m.state)).toEqual(["closed"]);
    expect(board.features[0]?.stages[6]?.state).toBe("failed");
    expect(board.features[1]?.stages[6]?.state).toBe("verified");
    expect(board.metrics).toMatchObject({ misses: 6, closed: 2, rules: 1, tests: 1 });
  });

  it("moves a merged feature back to Close loop while one of its misses is open", () => {
    const github = read({ "f-alpha": { pull: pullOf(1, "merged") } }, { pulls: { 1: "merged", 4: "merged" } });
    expect(buildBoard(input({ github, misses: [miss()] })).features[0]).toMatchObject({
      merged: true,
      currentStage: 7,
    });
    expect(buildBoard(input({ github, misses: [miss({ pr: 4 })] })).features[0]).toMatchObject({ currentStage: 8 });
  });

  it("does not know the state of a miss whose pull request the read did not cover", () => {
    const board = buildBoard(input({ github: read(), misses: [miss({ pr: 12 })] }));
    expect(board.features[0]?.misses[0]?.state).toBe("unknown");
    expect(board.features[0]?.stages[6]?.state).toBe("reported");
  });
});

describe("the board when the read failed, or has not been made", () => {
  const failed: Facts = {
    status: "error",
    readAt: minutesAgo(2),
    code: "token_rejected",
    message: "GitHub refused the token.",
  };

  it("carries the failure, verifies nothing, and still shows what the events report", () => {
    const board = buildBoard(input({ github: failed, groups: [group()], misses: [miss({ pr: 4 })] }));
    expect(board.github).toEqual({
      status: "error",
      readAt: minutesAgo(2).toISOString(),
      code: "token_rejected",
      message: "GitHub refused the token.",
    });
    expect(board.project.defaultBranch).toBeNull();
    const states = board.features.flatMap((f) => f.stages.map((s) => s.state));
    expect(states).not.toContain("verified");
    expect(board.features[0]?.stages[3]?.state).toBe("reported");
    expect(board.features[0]?.misses[0]?.state).toBe("unknown");
    expect(board.metrics).toMatchObject({ misses: 1, closed: null, rules: null, tests: null });
  });

  it("says unread with nothing kept", () => {
    const board = buildBoard(input({ github: { status: "unread" } }));
    expect(board.github).toEqual({ status: "unread" });
    expect(board.features.flatMap((f) => f.stages.map((s) => s.state))).toEqual(Array(16).fill("not_started"));
  });
});

describe("the strip", () => {
  it("shows the newest event with its stage and feature, and the ten newest", () => {
    const recent = Array.from({ length: 12 }, (_, i) => event({ path: `src/alpha/${i}.ts` }));
    const live = buildBoard(input({ recent })).live;
    expect(live.active).toBe(true);
    expect(live.recent).toHaveLength(10);
    expect(live.last).toEqual(live.recent[0]);
    expect(live.last).toMatchObject({
      tool: "Edit",
      path: "src/alpha/0.ts",
      branch: "alpha",
      stage: 4,
      stageName: "Build",
      feature: { key: "alpha", title: "alpha" },
    });
    expect(typeof live.last?.id).toBe("string");
  });

  it("is active while the newest event arrived under two minutes ago, by the server's clock", () => {
    const at = (ms: number, hookClock = NOW) =>
      buildBoard(input({ recent: [event({ receivedAt: new Date(NOW.getTime() - ms), at: hookClock })] })).live.active;
    expect(at(0)).toBe(true);
    expect(at(ACTIVE_MS - 1)).toBe(true);
    expect(at(ACTIVE_MS)).toBe(false);
    // An old time written by the hook does not make a fresh event stale, and a fresh one does not revive an old event.
    expect(at(1_000, new Date("2026-01-02T03:04:05Z"))).toBe(true);
    expect(at(ACTIVE_MS + 1, NOW)).toBe(false);
  });

  it("shows an event that belongs nowhere, with no stage and no feature", () => {
    const live = buildBoard(input({ recent: [event({ branch: "main", path: "README.md" })] })).live;
    expect(live.last).toMatchObject({ stage: null, stageName: null, feature: null });
  });
});

describe("the list of events", () => {
  it("gives each event the feature and the stage it stands for, and the hook's own time", () => {
    const listed = listedEvents(
      [
        event({ path: "README.md", at: new Date("2026-01-02T03:04:05.000Z") }),
        event({ path: null, stage: 5, tool: "Bash" }),
        event({ branch: "main", path: "CLAUDE.md" }),
      ],
      project(),
      [feature("alpha")],
    );
    expect(listed[0]).toMatchObject({
      path: "README.md",
      stage: null,
      feature: "alpha",
      at: "2026-01-02T03:04:05.000Z",
    });
    expect(listed[1]).toMatchObject({ tool: "Bash", path: null, stage: 5, feature: "alpha" });
    expect(listed[2]).toMatchObject({ path: "CLAUDE.md", stage: 2, feature: null });
  });
});
