import { tool } from "ai";
import type { ArtifactStore } from "@/lib/artifacts";
import { ToolError, currentContent, loadOwned, type EditOutput } from "@/lib/tools/shared";
import { DiagramSyntaxError, parseSource } from "./formats";
import { normalizeGraph } from "./formats/graph";
import { isFlowchart, parseFlowchart } from "./formats/mermaid-flowchart";
import { applyDiagramOps } from "./operations";
import { parseScene } from "./scene";
import { createDiagramInput, updateDiagramInput, type DiagramOperation } from "./schemas";

/** The create_diagram output, as the client sees it in message parts. */
export type CreateDiagramOutput = {
  artifactId: string;
  title: string;
  mermaid?: string;
  /** Graph JSON or DOT/PlantUML/D2 source (G10), already checked; the browser draws it. */
  source?: { language: "graph" | "dot" | "plantuml" | "d2"; code: string };
  elements?: unknown[];
};

/** Validate and convert the diagram input before an artifact exists, so bad source fails with a readable error. */
export function diagramContent(input: {
  mermaid?: string;
  graph?: Parameters<typeof normalizeGraph>[0];
  source?: { language: "dot" | "plantuml" | "d2"; code: string };
  elements?: unknown[];
}): Omit<CreateDiagramOutput, "artifactId" | "title"> {
  try {
    if (input.mermaid) {
      // Flowcharts are checked here (other Mermaid types are converted, and can only fail, in the browser).
      if (isFlowchart(input.mermaid)) parseFlowchart(input.mermaid);
      return { mermaid: input.mermaid };
    }
    if (input.graph) {
      normalizeGraph(input.graph);
      return { source: { language: "graph", code: JSON.stringify(input.graph, null, 2) } };
    }
    if (input.source) {
      parseSource(input.source.language, input.source.code);
      return { source: input.source };
    }
    return { elements: input.elements };
  } catch (e) {
    if (e instanceof DiagramSyntaxError)
      throw new ToolError(`Could not read the diagram: ${e.message}. Fix it and call create_diagram again.`);
    throw e;
  }
}

/** The tools the Diagrams module adds to a chat turn, bound to one conversation. */
export function diagramTools(store: ArtifactStore, conversationId: string) {
  return {
    create_diagram: tool({
      description:
        "Create a diagram artifact from exactly one of: Mermaid source, a graph (nodes, edges, groups), Graphviz DOT/PlantUML/D2 source, or Excalidraw element skeletons. It is converted into an editable Excalidraw drawing.",
      inputSchema: createDiagramInput,
      execute: async (input): Promise<CreateDiagramOutput> => {
        const content = diagramContent(input);
        // Version 1 is saved by the browser after converting (docs/DECISIONS.md #2).
        const { id } = await store.createArtifact({
          conversationId,
          kind: "diagram",
          title: input.title,
          content: null,
          author: "ai",
        });
        return { artifactId: id, title: input.title, ...content };
      },
    }),

    update_diagram: tool({
      description:
        "Change an existing diagram with add/remove/relabel/restyle operations that reference element ids from the element list. Never redraw the whole diagram.",
      inputSchema: updateDiagramInput,
      execute: async ({ artifact_id, operations }): Promise<EditOutput> => {
        const artifact = await loadOwned(store, conversationId, artifact_id, ["diagram"]);
        const next = applyDiagramOps(parseScene(currentContent(artifact)), operations);
        const version = await store.addVersion(artifact.id, JSON.stringify(next), "ai");
        return { artifactId: artifact.id, versionNo: version.versionNo };
      },
    }),
  };
}

/**
 * Operations allowed when the user asked about specific shapes (G6): changes to
 * the selected ids only, plus new elements (which may connect to them).
 */
export function checkSelectionScope(operations: DiagramOperation[], selectedIds: string[]): void {
  const allowed = new Set(selectedIds);
  for (const op of operations) {
    if (op.op === "add") {
      if (op.id) allowed.add(op.id);
      continue;
    }
    if (op.op === "preset") throw new ToolError("Restyle only the selected shapes, not the whole diagram.");
    if (!allowed.has(op.id)) {
      throw new ToolError(`Element ${op.id} is not selected. Only change: ${selectedIds.join(", ")}.`);
    }
  }
}

/** update_diagram restricted to the user's selection, for "Ask AI" on selected shapes. */
export function diagramSelectionTools(store: ArtifactStore, artifactId: string, selectedIds: string[]) {
  return {
    update_diagram: tool({
      description:
        "Change the selected shapes with add/remove/relabel/restyle operations. Only the selected ids may be removed, relabelled or restyled.",
      inputSchema: updateDiagramInput,
      execute: async ({ artifact_id, operations }): Promise<EditOutput> => {
        if (artifact_id !== artifactId) throw new ToolError(`Use artifact_id ${artifactId}.`);
        checkSelectionScope(operations, selectedIds);
        const artifact = await store.getArtifact(artifactId);
        if (!artifact || artifact.kind !== "diagram") throw new ToolError("Diagram not found.");
        const next = applyDiagramOps(parseScene(currentContent(artifact)), operations);
        const version = await store.addVersion(artifactId, JSON.stringify(next), "ai");
        return { artifactId, versionNo: version.versionNo };
      },
    }),
  };
}
