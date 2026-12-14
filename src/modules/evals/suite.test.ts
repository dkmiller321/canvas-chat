import { describe, expect, it, vi } from "vitest";
import { createEvalMockModel } from "@/modules/evals/mock-model";
import { runAttempt } from "./attempt";
import { EVAL_ARTIFACT_ID, GROUP_IDS, groupOfCase, type GroupId } from "./case";
import { SUITE, groupsFor } from "./suite";

// A run must never reach the database (PRD M3): any use of it fails these tests.
vi.mock("@/db/client", () => ({
  db: new Proxy(
    {},
    {
      get() {
        throw new Error("An eval attempt touched the database");
      },
    },
  ),
}));

const never = new AbortController().signal;

/** Run one case on a mock model, as a run would. `nth` is 1-based, as in docs/E2E_TESTS.md §6.4. */
function attempt(modelId: string, groupId: GroupId, nth: number, signal = never) {
  const group = SUITE.find((g) => g.id === groupId)!;
  const c = group.cases[nth - 1]!;
  const model = createEvalMockModel(modelId, { group: group.id, index: nth - 1, reference: c.reference });
  return runAttempt(model, group, c, signal);
}

describe("the built-in suite", () => {
  it("has the ten groups in order, with enough cases", () => {
    expect(SUITE.map((g) => g.id)).toEqual([...GROUP_IDS]);
    for (const group of SUITE) expect(group.cases.length, group.id).toBeGreaterThanOrEqual(3);
    expect(SUITE.flatMap((g) => g.cases).length).toBeGreaterThanOrEqual(30);
  });

  it("gives every case a unique id that names its group", () => {
    const ids = SUITE.flatMap((g) => g.cases.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of SUITE) for (const c of group.cases) expect(groupOfCase(c.id)).toBe(group.id);
  });

  it("marks the task-model groups", () => {
    expect(SUITE.filter((g) => g.role === "task").map((g) => g.id)).toEqual(["quick-actions", "title"]);
  });

  it("returns the chosen groups in suite order", () => {
    expect(groupsFor(["title", "chat-answer"]).map((g) => g.id)).toEqual(["chat-answer", "title"]);
    expect(groupsFor()).toHaveLength(10);
  });
});

describe("reference answers (S30)", () => {
  for (const group of SUITE) {
    it(`pass every check in ${group.id}, on the first call`, async () => {
      const results = await Promise.all(group.cases.map((_, i) => attempt("mock/alpha", group.id, i + 1)));
      results.forEach((r, i) => {
        const id = group.cases[i]!.id;
        expect({ id, outcome: r.outcome, failedCheck: r.failedCheck, reason: r.reason }).toEqual({
          id,
          outcome: "pass",
          failedCheck: null,
          reason: null,
        });
        expect(r.firstTry, id).toBe(true);
        expect(r.transcript, id).toHaveLength(1);
        expect([r.inputTokens, r.outputTokens, r.cost], id).toEqual([1000, 200, 0.002]);
      });
    });
  }
});

describe("answers a real model gave", () => {
  it("accepts an edit that moves the neighbouring dates along with move day", async () => {
    // inclusionai/ling-3.0-flash-vl, 2026-12-13: failed rest-unchanged, though the edit is a sensible one.
    const group = SUITE.find((g) => g.id === "edit-document")!;
    const index = group.cases.findIndex((c) => c.id === "edit-document/change-date");
    const reference = {
      tool: "edit_document",
      input: {
        artifact_id: EVAL_ARTIFACT_ID,
        edits: [
          { find: "the new building on March 14", replace: "the new building on March 21" },
          {
            find: "| Pack shared areas | March 12 |\n| Move day | March 14 |\n| Unpack and test | March 15 |",
            replace: "| Pack shared areas | March 19 |\n| Move day | March 21 |\n| Unpack and test | March 22 |",
          },
        ],
      },
    };
    const model = createEvalMockModel("mock/alpha", { group: group.id, index, reference });
    const r = await runAttempt(model, group, group.cases[index]!, never);
    expect([r.outcome, r.failedCheck, r.reason]).toEqual(["pass", null, null]);
  });
});

describe("a reply without the tool call the feature requires", () => {
  // inclusionai/ling-3.0-flash-vl, 2026-12-13: answered a quick action in plain text. That was scored "not run".
  const forced = SUITE.filter((g) => g.call === "rewrite" || g.call === "diagram-rewrite");

  it("covers the three groups whose call forces a tool", () => {
    expect(forced.map((g) => g.id)).toEqual(["rewrite-selection", "quick-actions", "edit-selected-shapes"]);
  });

  for (const group of forced) {
    it(`fails every case in ${group.id}, shows the reply and charges for the call`, async () => {
      const tool = group.call === "rewrite" ? "rewrite_selection" : "update_diagram";
      const reference = { text: "Sure, here is the new version." };
      const results = await Promise.all(
        group.cases.map((c, index) =>
          runAttempt(createEvalMockModel("mock/alpha", { group: group.id, index, reference }), group, c, never),
        ),
      );
      results.forEach((r, i) => {
        const id = group.cases[i]!.id;
        expect({ id, outcome: r.outcome, reason: r.reason }).toEqual({
          id,
          outcome: "fail",
          reason: `The model did not call ${tool}.`,
        });
        expect(r.failedCheck, id).toMatch(/-applies$/);
        expect(r.transcript, id).toEqual([{ text: reference.text, toolCalls: [] }]);
        expect([r.inputTokens, r.outputTokens, r.cost], id).toEqual([1000, 200, 0.002]);
      });
    });
  }
});

describe("mock/beta scripts", () => {
  it("S31: a bad edit, then the reference answer, passes but not on the first try", async () => {
    const r = await attempt("mock/beta", "edit-document", 1);
    expect(r).toMatchObject({ outcome: "pass", firstTry: false, inputTokens: 2000, cost: 0.004 });
    expect(r.transcript).toHaveLength(2);
    expect(r.transcript[0]?.toolCalls[0]?.error).toContain("TEXT THAT DOES NOT EXIST");
  });

  it("S32: a bad edit on every call fails edit-applies at chat's retry limit", async () => {
    const r = await attempt("mock/beta", "edit-document", 2);
    expect(r).toMatchObject({ outcome: "fail", failedCheck: "edit-applies", firstTry: null });
    expect(r.reason).toContain("was not found");
    expect(r.transcript).toHaveLength(5);
  });

  it("S33: invalid Mermaid fails diagram-valid, with the parser's message", async () => {
    const r = await attempt("mock/beta", "create-diagram", 1);
    expect(r).toMatchObject({ outcome: "fail", failedCheck: "diagram-valid" });
    expect(r.reason).toContain("line 2");
  });

  it("S34: a whole-diagram preset fails inside-selection after the one retry", async () => {
    const r = await attempt("mock/beta", "edit-selected-shapes", 1);
    expect(r).toMatchObject({ outcome: "fail", failedCheck: "inside-selection" });
    expect(r.transcript).toHaveLength(2);
    expect(JSON.stringify(r.transcript)).toContain("preset");
  });

  it("S35: a document instead of an answer fails no-tool-call", async () => {
    const r = await attempt("mock/beta", "chat-answer", 1);
    expect(r).toMatchObject({ outcome: "fail", failedCheck: "no-tool-call" });
    expect(r.reason).toContain("create_document");
  });

  it("S36: a rate limit that survives the retry is not run, and costs nothing", async () => {
    const r = await attempt("mock/beta", "title", 1);
    expect(r).toMatchObject({ outcome: "not_run", failedCheck: null, firstTry: null, cost: 0 });
    expect(r.reason).toContain("rate limit");
    expect(r.transcript).toEqual([]);
  }, 10_000);

  it("leaves every other case to the reference answer", async () => {
    const r = await attempt("mock/beta", "edit-document", 3);
    expect(r).toMatchObject({ outcome: "pass", firstTry: true });
  });
});

describe("an attempt that is cut short", () => {
  it("is not run when the run is cancelled", async () => {
    const cancel = new AbortController();
    const running = attempt("mock/gamma", "title", 1, cancel.signal);
    cancel.abort();
    expect(await running).toMatchObject({ outcome: "not_run", reason: "The run was cancelled." });
  });
});
