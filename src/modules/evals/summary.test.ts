import { describe, expect, it } from "vitest";
import { summarize, type ResultRow } from "./summary";

const row = (model: string, caseId: string, over: Partial<ResultRow> = {}): ResultRow => ({
  model,
  caseId,
  outcome: "pass",
  firstTry: true,
  durationMs: 100,
  cost: 0.002,
  ...over,
});

describe("summarize", () => {
  it("counts passes, fails and attempts that did not run, per model and group", () => {
    const [alpha, beta] = summarize(
      ["mock/alpha", "mock/beta"],
      ["title", "create-code"],
      [
        row("mock/alpha", "title/trip"),
        row("mock/alpha", "title/script"),
        row("mock/alpha", "create-code/python"),
        row("mock/beta", "title/trip", { outcome: "not_run", firstTry: null, durationMs: 0, cost: 0 }),
        row("mock/beta", "title/script", { outcome: "fail", firstTry: null }),
      ],
    );
    expect(alpha?.groups).toEqual([
      { group: "title", passed: 2, failed: 0, notRun: 0, firstTry: null },
      { group: "create-code", passed: 1, failed: 0, notRun: 0, firstTry: null },
    ]);
    expect(beta?.groups).toEqual([
      { group: "title", passed: 0, failed: 1, notRun: 1, firstTry: null },
      { group: "create-code", passed: 0, failed: 0, notRun: 0, firstTry: null },
    ]);
  });

  it("splits the edit groups' passes into first try and after a retry (M12)", () => {
    const [summary] = summarize(
      ["m"],
      ["edit-document", "rewrite-selection", "edit-diagram", "edit-selected-shapes", "chat-answer"],
      [
        row("m", "edit-document/change-date"),
        row("m", "edit-document/add-item", { firstTry: false }),
        row("m", "edit-document/delete-section", { outcome: "fail", firstTry: null }),
        row("m", "chat-answer/explain"),
      ],
    );
    expect(summary?.groups.map((g) => [g.group, g.passed, g.firstTry])).toEqual([
      ["edit-document", 2, 1],
      ["rewrite-selection", 0, 0],
      ["edit-diagram", 0, 0],
      ["edit-selected-shapes", 0, 0],
      ["chat-answer", 1, null],
    ]);
  });

  it("adds up the cost and takes the median time of the attempts that ran", () => {
    const [summary] = summarize(
      ["m"],
      ["title"],
      [
        row("m", "title/a", { durationMs: 900, cost: 0.25 }),
        row("m", "title/b", { durationMs: 100, cost: 0.25 }),
        row("m", "title/c", { durationMs: 300, cost: 0.5, outcome: "fail", firstTry: null }),
        row("m", "title/d", { durationMs: 0, cost: 0, outcome: "not_run", firstTry: null }),
      ],
    );
    expect(summary).toMatchObject({ cost: 1, medianMs: 300 });
    expect(summarize(["m"], ["title"], [])[0]).toMatchObject({ cost: 0, medianMs: 0 });
    expect(
      summarize(["m"], ["title"], [row("m", "title/a", { durationMs: 200 }), row("m", "title/b")])[0]?.medianMs,
    ).toBe(150);
  });

  // M14: results from two suite versions are never combined. A run is summarised from
  // its own rows alone, so an old run keeps cases the suite has since dropped, and
  // today's suite adds nothing to it.
  it("summarises a run of an older suite from that run's rows alone", () => {
    const old = [row("m", "title/dropped-since"), row("m", "title/also-dropped", { outcome: "fail", firstTry: null })];
    const [summary] = summarize(["m"], ["title", "retired-group"], [...old, row("m", "retired-group/case")]);
    expect(summary?.groups).toEqual([
      { group: "title", passed: 1, failed: 1, notRun: 0, firstTry: null },
      { group: "retired-group", passed: 1, failed: 0, notRun: 0, firstTry: null },
    ]);
  });
});
