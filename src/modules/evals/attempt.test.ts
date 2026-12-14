import type { ToolSet } from "ai";
import { describe, expect, it } from "vitest";
import { loadArtifactContext } from "@/modules/chat/llm/artifact-context";
import { CHAT_DEADLINE_MS, REWRITE_DEADLINE_MS, chatCall, rewriteCall, titleCall } from "@/modules/chat/llm/calls";
import { buildInstructions } from "@/modules/chat/llm/context";
import {
  CODE_REWRITE_INSTRUCTIONS,
  REWRITE_INSTRUCTIONS,
  buildRewriteMessage,
} from "@/modules/chat/llm/rewrite-prompt";
import { TITLE_INSTRUCTIONS } from "@/modules/chat/llm/title";
import { chatTools, rewriteTools } from "@/modules/chat/tools";
import {
  DIAGRAM_REWRITE_DEADLINE_MS,
  DIAGRAM_REWRITE_INSTRUCTIONS,
  buildDiagramRewriteMessage,
  diagramRewriteCall,
} from "@/modules/diagrams/rewrite";
import { diagramSelectionTools, diagramTools } from "@/modules/diagrams/tools";
import { parseScene, summarizeScene } from "@/modules/diagrams/scene";
import { buildCall, seedStore } from "./attempt";
import { EVAL_ARTIFACT_ID, EVAL_CONVERSATION_ID, type EvalCase, type EvalGroup } from "./case";
import { SUITE } from "./suite";

/** A tool set as the model sees it: names, descriptions and input schemas. */
const definitions = (tools: ToolSet | undefined) =>
  Object.entries(tools ?? {}).map(([name, t]) => ({ name, description: t.description, schema: t.inputSchema }));

const cases = (call: EvalGroup["call"]): [string, EvalGroup, EvalCase][] =>
  SUITE.filter((g) => g.call === call).flatMap((g) => g.cases.map((c): [string, EvalGroup, EvalCase] => [c.id, g, c]));

// PRD M2: an eval must send what the live feature sends. Each case's call is held
// here to the instructions, context, tools and limits the routes are built from.
describe("a run's calls are the live feature's calls", () => {
  it.each(cases("chat"))("%s goes through a chat turn", async (_id, group, c) => {
    const store = seedStore(c);
    const { call, deadlineMs } = await buildCall(store, group, c);
    const open = c.start ? EVAL_ARTIFACT_ID : null;

    expect(call.instructions).toBe(buildInstructions(await loadArtifactContext(store, EVAL_CONVERSATION_ID, open)));
    expect(definitions(call.tools)).toEqual(
      definitions({ ...chatTools(store, EVAL_CONVERSATION_ID), ...diagramTools(store, EVAL_CONVERSATION_ID) }),
    );
    expect(call.prompt).toBe(c.request);
    expect(call.toolChoice).toBeUndefined();
    expect(deadlineMs).toBe(CHAT_DEADLINE_MS);

    // Chat's own retry limit, plus the early stop once a tool call has worked.
    const live = await chatCall(store, EVAL_CONVERSATION_ID, open);
    expect(call.stopWhen).toHaveLength(2);
    expect((call.stopWhen as unknown[])[0]).toBe(live.stopWhen);
  });

  it("shows a chat case its starting document, as the open artifact", async () => {
    const [, group, c] = cases("chat").find(([id]) => id === "edit-document/change-date")!;
    const { call } = await buildCall(seedStore(c), group, c);
    expect(call.instructions).toContain(`"id":"${EVAL_ARTIFACT_ID}"`);
    expect(call.instructions).toContain("| Move day | March 14 |");
  });

  it.each(cases("rewrite"))("%s goes through highlight-to-edit", async (_id, group, c) => {
    const store = seedStore(c);
    const { call, deadlineMs } = await buildCall(store, group, c);
    const start = c.start!;
    const live = rewriteCall(
      store,
      { id: EVAL_ARTIFACT_ID, kind: start.kind as "document" | "code", content: start.content },
      { instruction: c.request, selectedText: c.selection ?? null },
    );

    expect(call.instructions).toBe(start.kind === "code" ? CODE_REWRITE_INSTRUCTIONS : REWRITE_INSTRUCTIONS);
    expect(call.prompt).toBe(
      buildRewriteMessage({
        artifactId: EVAL_ARTIFACT_ID,
        instruction: c.request,
        selectedText: c.selection ?? start.content,
        document: start.content,
      }),
    );
    expect(definitions(call.tools)).toEqual(definitions(rewriteTools(store, EVAL_ARTIFACT_ID, c.selection ?? null)));
    expect(call.toolChoice).toEqual({ type: "tool", toolName: "rewrite_selection" });
    expect(call.stopWhen).toBe(live.stopWhen);
    expect(deadlineMs).toBe(REWRITE_DEADLINE_MS);
  });

  it.each(cases("diagram-rewrite"))("%s goes through Ask AI on shapes", async (_id, group, c) => {
    const store = seedStore(c);
    const { call, deadlineMs } = await buildCall(store, group, c);
    const start = { id: EVAL_ARTIFACT_ID, content: c.start!.content };
    const live = diagramRewriteCall(store, start, { instruction: c.request, selectedIds: c.selectedIds! });

    expect(call.instructions).toBe(DIAGRAM_REWRITE_INSTRUCTIONS);
    expect(call.prompt).toBe(
      buildDiagramRewriteMessage({
        artifactId: EVAL_ARTIFACT_ID,
        instruction: c.request,
        selectedIds: c.selectedIds!,
        elements: summarizeScene(parseScene(start.content)),
      }),
    );
    expect(definitions(call.tools)).toEqual(
      definitions(diagramSelectionTools(store, EVAL_ARTIFACT_ID, c.selectedIds!)),
    );
    expect(call.toolChoice).toEqual({ type: "tool", toolName: "update_diagram" });
    expect(call.maxOutputTokens).toBe(4000);
    expect(call.stopWhen).toBe(live.stopWhen);
    expect(deadlineMs).toBe(DIAGRAM_REWRITE_DEADLINE_MS);
  });

  it.each(cases("title"))("%s goes through the title call", async (_id, group, c) => {
    const { call, deadlineMs } = await buildCall(seedStore(c), group, c);
    expect(call).toEqual(titleCall(c.request));
    expect(call.instructions).toBe(TITLE_INSTRUCTIONS);
    expect(call.tools).toBeUndefined();
    expect(call.maxOutputTokens).toBe(30);
    expect(deadlineMs).toBe(CHAT_DEADLINE_MS);
  });

  it("covers every case in the suite", () => {
    const covered = (["chat", "rewrite", "diagram-rewrite", "title"] as const).flatMap(cases);
    expect(covered).toHaveLength(SUITE.flatMap((g) => g.cases).length);
  });
});

describe("an attempt's starting state", () => {
  it("is a fresh in-memory copy for every attempt", async () => {
    const c = cases("chat").find(([id]) => id === "edit-document/change-date")![2];
    const first = seedStore(c);
    await first.addVersion(EVAL_ARTIFACT_ID, "changed", "ai");
    const second = await seedStore(c).getArtifact(EVAL_ARTIFACT_ID);
    expect(second?.currentVersion).toMatchObject({ versionNo: 1, content: c.start!.content });
  });
});
