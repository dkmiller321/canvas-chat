import type { ArtifactStore } from "@/lib/artifacts";
import { oneRetry } from "@/lib/llm/call-limits";
import { parseScene, summarizeScene, type ElementSummary } from "./scene";
import { diagramSelectionTools } from "./tools";

/** "Ask AI" on selected diagram shapes (G6): the message format and the model call. */

export type DiagramRewriteRequest = {
  artifactId: string;
  instruction: string;
  selectedIds: string[];
  elements: ElementSummary[];
};

export const DIAGRAM_REWRITE_INSTRUCTIONS = `You change the selected shapes of an Excalidraw diagram.
Call update_diagram exactly once. Remove, relabel or restyle only the selected ids; you may add new elements connected to them.
Element ids and positions are in the element list.`;

/** Shape edits are small: a minute and a short reply are plenty. */
export const DIAGRAM_REWRITE_DEADLINE_MS = 60_000;

export function buildDiagramRewriteMessage(r: DiagramRewriteRequest): string {
  return [
    `Diagram id: ${r.artifactId}`,
    `Selected ids: ${r.selectedIds.join(", ")}`,
    `Instruction: ${r.instruction}`,
    `<elements>\n${JSON.stringify(r.elements)}\n</elements>`,
  ].join("\n\n");
}

export function parseDiagramRewriteMessage(text: string): DiagramRewriteRequest | null {
  const artifactId = text.match(/^Diagram id: (.+)$/m)?.[1];
  const selected = text.match(/^Selected ids: (.*)$/m)?.[1];
  const instruction = text.match(/^Instruction: (.+)$/m)?.[1];
  const elements = text.match(/<elements>\n([\s\S]*?)\n<\/elements>/)?.[1];
  if (!artifactId || selected === undefined || !instruction || elements === undefined) return null;
  return {
    artifactId,
    instruction,
    selectedIds: selected
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    elements: JSON.parse(elements) as ElementSummary[],
  };
}

/** The model call, minus the model and the abort signal. The route and the eval runner both build it here (PRD M2). */
export function diagramRewriteCall(
  store: ArtifactStore,
  artifact: { id: string; content: string },
  request: { instruction: string; selectedIds: string[] },
) {
  return {
    maxOutputTokens: 4000,
    instructions: DIAGRAM_REWRITE_INSTRUCTIONS,
    prompt: buildDiagramRewriteMessage({
      artifactId: artifact.id,
      instruction: request.instruction,
      selectedIds: request.selectedIds,
      elements: summarizeScene(parseScene(artifact.content)),
    }),
    tools: diagramSelectionTools(store, artifact.id, request.selectedIds),
    toolChoice: { type: "tool", toolName: "update_diagram" } as const,
    stopWhen: oneRetry,
  };
}
