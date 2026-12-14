import { describe, expect, it } from "vitest";
import type { ArtifactDto } from "@/lib/artifacts";
import { applyDiagramOps } from "@/modules/diagrams/operations";
import type { DiagramOperation } from "@/modules/diagrams/schemas";
import type { Check, Outcome, Step } from "./case";
import {
  applies,
  colourIs,
  created,
  diagramValid,
  hasConnections,
  hasEmoji,
  hasGroup,
  hasNodes,
  headingsSurvive,
  idsKept,
  insideSelection,
  labelIs,
  language,
  linesKept,
  noFence,
  noMarkdown,
  noMarkupLeak,
  othersUntouched,
  passageReplaced,
  removed,
  restUnchanged,
  sameWording,
  selectionOnly,
  shapeAdded,
  shortTitle,
  singleLine,
  titleWritten,
  wordsChange,
} from "./checks";
import { DASHBOARD_BOX, LOGIN_BOX, LOGIN_FLOW, USER_BOX } from "./fixtures";

const outcome = (over: Partial<Outcome> = {}): Outcome => ({ steps: [], after: null, created: [], ...over });
const says = (text: string) => outcome({ steps: [{ text, toolCalls: [] }] });
const call = (tool: string, input: unknown, answer: { output?: unknown; error?: string }): Step => ({
  text: "",
  toolCalls: [{ tool, input, ...answer }],
});
const after = (text: string) => outcome({ after: text });
const artifact = (kind: ArtifactDto["kind"], content: string, lang: string | null = null): ArtifactDto => ({
  id: crypto.randomUUID(),
  conversationId: "c",
  kind,
  title: "T",
  language: lang,
  currentVersion: { versionNo: 1, author: "ai", content, createdAt: "" },
});
/** The names of the checks that fail. */
const failing = (checks: Check[], o: Outcome) => checks.filter((c) => c.test(o) !== null).map((c) => c.name);

describe("title checks", () => {
  const all = [titleWritten, singleLine, noMarkdown, shortTitle];

  it("accept a short plain line", () => {
    expect(failing(all, says("Three-Day Lisbon Trip Plan"))).toEqual([]);
  });

  it("catch an empty reply, an answer after the title, Markdown and a long line", () => {
    expect(failing(all, says(""))).toEqual(["title-written"]);
    expect(failing(all, says("Lisbon Trip\n\nSure, here is a plan."))).toEqual(["single-line"]);
    expect(failing(all, says("# Lisbon Trip"))).toEqual(["no-markdown"]);
    expect(failing(all, says("**Lisbon Trip**"))).toEqual(["no-markdown"]);
    expect(failing(all, says("TCP is connection oriented and reliable while UDP is neither of those"))).toEqual([
      "short",
    ]);
  });
});

describe("tool calls that must go through", () => {
  const check = applies("edit-applies", "edit_document");

  it("pass once a call worked, even after a failed one", () => {
    const steps = [call("edit_document", {}, { error: "not found" }), call("edit_document", {}, { output: {} })];
    expect(check.test(outcome({ steps }))).toBeNull();
  });

  it("give the last error, or say the tool was never called", () => {
    const steps = [call("edit_document", {}, { error: "first" }), call("edit_document", {}, { error: "second" })];
    expect(check.test(outcome({ steps }))).toBe("second");
    expect(check.test(says("Done!"))).toBe("The model did not call edit_document.");
  });

  it("want exactly one new artifact of the kind", () => {
    const check = created("document", "create_document");
    const steps = [call("create_document", {}, { output: {} })];
    expect(check.test(outcome({ steps, created: [artifact("document", "# A")] }))).toBeNull();
    expect(
      check.test(outcome({ steps, created: [artifact("document", "# A"), artifact("document", "# B")] })),
    ).toContain("2 artifacts");
    expect(check.test(outcome({ steps, created: [artifact("code", "x")] }))).toContain("one document was asked for");
  });
});

describe("document edits", () => {
  const before = "# Plan\n\nMove on March 14.\n\n## Risks\n\n- Lift\n- Desks\n";

  it("accept a change to the lines the request is about", () => {
    const check = restUnchanged(before, ["Move on March 14."]);
    expect(check.test(after(before.replace("March 14", "March 21")))).toBeNull();
  });

  it("catch a change to any other line", () => {
    const check = restUnchanged(before, ["Move on March 14."]);
    expect(check.test(after(before.replace("- Lift", "- Elevator")))).toContain('"- Lift"');
  });

  it("catch a rewrite that adds far more than the change needs", () => {
    const check = restUnchanged(before);
    expect(check.test(after(`${before}\n- a\n- b\n- c`))).toBeNull();
    expect(check.test(after(`${before}\n- a\n- b\n- c\n- d`))).toContain("4 lines were added");
  });

  it("let comments be added to code, but not code changed", () => {
    const code = "def f(n):\n    return n + 1\n";
    expect(linesKept(code).test(after("# Add one.\ndef f(n):\n    return n + 1  # the sum\n"))).toBeNull();
    expect(linesKept(code).test(after("def f(n):\n    return n + 2\n"))).toContain("return n + 1");
  });
});

describe("rewrites", () => {
  const selection = "The second paragraph is the selected one.";
  const before = `# Handbook\n\nThe first paragraph stays as it is.\n\n${selection}\n\nThe third one stays too.\n`;

  it("see that the passage changed", () => {
    expect(passageReplaced(before, selection).test(after(before))).toBe("The passage was returned unchanged.");
    expect(passageReplaced(before, selection).test(after(before.replace(selection, "Shorter.")))).toBeNull();
  });

  it("catch the whole document returned where the passage was asked for", () => {
    const wholeDocument = before.replace(selection, before.trim());
    expect(selectionOnly(before, selection).test(after(wholeDocument))).toContain(
      "The first paragraph stays as it is.",
    );
    expect(selectionOnly(before, selection).test(after(before.replace(selection, "Shorter.")))).toBeNull();
  });

  it("catch tool-call markup in the text", () => {
    expect(noMarkupLeak.test(after("# Doc\n\nText.\n</selection>\n"))).toContain("</selection");
    expect(noMarkupLeak.test(after('{"replacement": "# Doc"}'))).toContain("replacement");
    expect(noMarkupLeak.test(after("# Doc\n\nA <b>bold</b> claim about selection and documents."))).toBeNull();
  });

  it("compare headings by level and order, so a translation passes", () => {
    const doc = "# A\n\ntext\n\n## B\n\ntext\n";
    expect(headingsSurvive(doc).test(after("# Un\n\ntexto\n\n## Dos\n\ntexto\n"))).toBeNull();
    expect(headingsSurvive(doc).test(after("# A\n\ntext and more text\n"))).toContain("2 before, 1 after");
    expect(headingsSurvive(doc).test(after("## A\n\ntext\n\n## B\n"))).toContain('"# ##" before, "## ##" after');
  });

  it("measure shorter and longer by word count", () => {
    const ten = "one two three four five six seven eight nine ten";
    expect(wordsChange(ten, "fewer").test(after("one two three four five six seven eight"))).toBeNull();
    expect(wordsChange(ten, "fewer").test(after("one two three four five six seven eight nine"))).toContain("10 words");
    expect(wordsChange(ten, "more").test(after(`${ten} eleven twelve`))).toBeNull();
    expect(wordsChange(ten, "more").test(after(`${ten} eleven`))).not.toBeNull();
  });

  it("let emoji be added but not words changed", () => {
    expect(sameWording("## Steps\n\nPour slowly.").test(after("## Steps 📝\n\nPour slowly. ☕"))).toBeNull();
    expect(sameWording("## Steps\n\nPour slowly.").test(after("## Steps 📝\n\nPour gently."))).not.toBeNull();
    expect(hasEmoji.test(after("Pour slowly."))).toBe("No emoji was added.");
  });
});

describe("code checks", () => {
  it("normalise the language and catch a Markdown fence", () => {
    const steps = [call("create_code", {}, { output: {} })];
    const fenced = outcome({ steps, created: [artifact("code", "```python\nprint(1)\n```", "py")] });
    expect(language("python").test(fenced)).toBeNull();
    expect(language("typescript").test(fenced)).toContain('"python"');
    expect(noFence.test(fenced)).toContain("fence");
    expect(noFence.test(outcome({ steps, created: [artifact("code", "print(1)\n", "python")] }))).toBeNull();
  });
});

describe("new diagrams", () => {
  const drew = (output: Record<string, unknown>) =>
    outcome({ steps: [call("create_diagram", {}, { output: { artifactId: "a", title: "T", ...output } })] });
  const graph = (nodes: Record<string, unknown>[], edges: Record<string, unknown>[] = []) =>
    drew({
      source: {
        language: "graph",
        code: JSON.stringify({ groups: [{ id: "be", label: "Backend" }], nodes, edges }),
      },
    });

  it("report the tool's own error when the diagram was refused", () => {
    const steps = [call("create_diagram", {}, { error: "Could not read the diagram: line 2: expected a node" })];
    expect(diagramValid.test(outcome({ steps }))).toContain("line 2");
    expect(diagramValid.test(says("Here is your diagram."))).toBe("The model did not call create_diagram.");
  });

  it("cannot check a sequence diagram on the server", () => {
    const sequence = drew({ mermaid: "sequenceDiagram\n  Alice->>Bob: Hello" });
    expect(diagramValid.test(sequence)).toContain("only be checked in the browser");
  });

  it("match labels by word, allowing plurals and other casing", () => {
    const er = drew({ mermaid: "erDiagram\n  CUSTOMERS ||--o{ ORDERS : places" });
    expect(hasNodes(["Customer", "Order"]).test(er)).toBeNull();
    expect(hasNodes(["Customer", "Product"]).test(er)).toBe("No node for: Product.");
  });

  it("check the direction of a connection only when asked to", () => {
    const flow = drew({ mermaid: "flowchart LR\n  A[Send email] --> B[Request reset]" });
    expect(hasConnections([["Request reset", "Send email"]]).test(flow)).toContain("Request reset → Send email");
    expect(hasConnections([["Request reset", "Send email"]], { directed: false }).test(flow)).toBeNull();
  });

  it("want every member inside the group", () => {
    const api = { id: "api", label: "API", group: "be" };
    const check = hasGroup("Backend", ["API", "Worker"]);
    expect(check.test(graph([api, { id: "w", label: "Worker", group: "be" }]))).toBeNull();
    expect(check.test(graph([api, { id: "w", label: "Worker" }]))).toBe("Not in the Backend group: Worker.");
    expect(hasGroup("Frontend", ["API"]).test(graph([api]))).toBe("No group called Frontend.");
  });

  it("read element skeletons as nodes and arrows", () => {
    const sketch = drew({
      elements: [
        { type: "rectangle", id: "a", x: 0, y: 0, label: { text: "Start" } },
        { type: "rectangle", id: "b", x: 200, y: 0, label: { text: "End" } },
        { type: "arrow", x: 0, y: 0, start: { id: "a" }, end: { id: "b" } },
      ],
    });
    expect(failing([diagramValid, hasNodes(["Start", "End"]), hasConnections([["Start", "End"]])], sketch)).toEqual([]);
  });
});

describe("diagram edits", () => {
  const edited = (ops: DiagramOperation[]) => after(JSON.stringify(applyDiagramOps(LOGIN_FLOW, ops)));
  const all = [USER_BOX, LOGIN_BOX, DASHBOARD_BOX];

  it("catch a diagram that was redrawn instead of edited", () => {
    const redrawn = edited([
      { op: "remove", id: LOGIN_BOX },
      { op: "add", type: "rectangle", label: "Sign in" },
    ]);
    expect(idsKept(LOGIN_FLOW, all).test(redrawn)).toContain('"Login" lost its id');
    expect(idsKept(LOGIN_FLOW, all).test(edited([{ op: "relabel", id: LOGIN_BOX, label: "Sign in" }]))).toBeNull();
  });

  it("see a relabel, a removal and an added, connected shape", () => {
    expect(labelIs(LOGIN_BOX, "Sign in").test(edited([{ op: "relabel", id: LOGIN_BOX, label: "Sign In" }]))).toBeNull();
    expect(labelIs(LOGIN_BOX, "Sign in").test(after(JSON.stringify(LOGIN_FLOW)))).toContain('"Login"');
    expect(removed([DASHBOARD_BOX]).test(edited([{ op: "remove", id: DASHBOARD_BOX }]))).toBeNull();
    expect(removed([DASHBOARD_BOX]).test(after(JSON.stringify(LOGIN_FLOW)))).toContain("Dashboard");

    const lone = edited([{ op: "add", type: "rectangle", label: "Logout" }]);
    const joined = edited([
      { op: "add", id: "new", type: "rectangle", label: "Logout" },
      { op: "add", type: "arrow", from: DASHBOARD_BOX, to: "new" },
    ]);
    expect(shapeAdded(LOGIN_FLOW, "Logout", DASHBOARD_BOX).test(lone)).toBe('"Logout" is not connected as asked.');
    expect(shapeAdded(LOGIN_FLOW, "Logout", DASHBOARD_BOX).test(joined)).toBeNull();
    expect(shapeAdded(LOGIN_FLOW, "Logout", DASHBOARD_BOX).test(after(JSON.stringify(LOGIN_FLOW)))).toContain(
      "No new shape",
    );
  });

  it("accept any shade of the colour, as fill or outline", () => {
    const restyled = (style: Partial<DiagramOperation>) =>
      edited([{ op: "restyle", id: LOGIN_BOX, ...style } as DiagramOperation]);
    expect(colourIs(LOGIN_BOX, "red").test(restyled({ backgroundColor: "#ffc9c9" }))).toBeNull();
    expect(colourIs(LOGIN_BOX, "red").test(restyled({ strokeColor: "red" }))).toBeNull();
    expect(colourIs(LOGIN_BOX, "blue").test(restyled({ backgroundColor: "#a5d8ff" }))).toBeNull();
    expect(colourIs(LOGIN_BOX, "blue").test(restyled({ backgroundColor: "#ffc9c9" }))).toBe("The shape is not blue.");
    expect(colourIs(LOGIN_BOX, "blue").test(after(JSON.stringify(LOGIN_FLOW)))).toBe("The shape is not blue.");
  });

  it("catch a change to a shape outside the request", () => {
    const check = othersUntouched(LOGIN_FLOW, [LOGIN_BOX]);
    expect(check.test(edited([{ op: "restyle", id: LOGIN_BOX, backgroundColor: "#a5d8ff" }]))).toBeNull();
    expect(check.test(edited([{ op: "preset", preset: "colorful" }]))).toContain("was restyled");
    expect(check.test(edited([{ op: "relabel", id: USER_BOX, label: "Visitor" }]))).toBe('"User" was relabelled.');
    expect(check.test(edited([{ op: "remove", id: DASHBOARD_BOX }]))).toBe('"Dashboard" was removed.');
  });

  it("hold the model's last call to the selection, with the app's own guard", () => {
    const tried = (operations: unknown) =>
      outcome({ steps: [call("update_diagram", { artifact_id: "a", operations }, { error: "refused" })] });
    const check = insideSelection([LOGIN_BOX]);
    expect(check.test(tried([{ op: "preset", preset: "monochrome" }]))).toContain("only the selected shapes");
    expect(check.test(tried([{ op: "relabel", id: USER_BOX, label: "x" }]))).toContain("is not selected");
    expect(check.test(tried([{ op: "relabel", id: LOGIN_BOX, label: "x" }]))).toBeNull();
    // A malformed call is not a scope problem: the next check reports that the edit did not apply.
    expect(check.test(tried("everything"))).toBeNull();
  });
});
