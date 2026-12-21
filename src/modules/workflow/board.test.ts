import { describe, expect, it } from "vitest";
import { ACTIVE_MS, buildBoard, listedEvents, type BoardInput, type StoredEvent, type StoredMiss } from "./board";
import type { EventGroup } from "./events";
import { NOW, feature, minutesAgo, project } from "./test-kit";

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
