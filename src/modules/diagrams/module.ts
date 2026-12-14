import type { Module } from "@/modules/types";
import { DIAGRAM_INSTRUCTIONS } from "./instructions";
import { parseScene, summarizeScene } from "./scene";
import { diagramTools } from "./tools";

/**
 * Diagrams: the diagram tools, the diagram canvas, formats, styles and layout, embeds,
 * the shape library and diagram export (PRD MOD8). A diagram is made in a chat, so the
 * module has no page and no sidebar entry, and it cannot be switched off.
 */
export const diagramsModule: Module = {
  id: "diagrams",
  name: "Diagrams",
  alwaysOn: true,
  routes: ["/api/library", "/api/artifacts/[id]/diagram-rewrite", "/render/diagram"],
  chat: {
    tools: diagramTools,
    artifactKinds: ["diagram"],
    instructions: DIAGRAM_INSTRUCTIONS,
    // The model works from the element list, never from the raw scene (PRD G4).
    open: (artifact) => ({ elements: summarizeScene(parseScene(artifact.content)) }),
    contentProblem: (content) => {
      try {
        parseScene(content);
        return null;
      } catch {
        return "Content is not an Excalidraw scene";
      }
    },
    // The AI writes Mermaid or a graph; the browser draws it and saves version 1 (docs/DECISIONS.md #2).
    firstVersionFromBrowser: true,
  },
  reset: async () => {
    const { clearLibrary } = await import("./library");
    await clearLibrary();
  },
};
