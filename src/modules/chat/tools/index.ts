import { tool } from "ai";
import type { ArtifactStore } from "@/lib/artifacts";
import { ToolError, currentContent, loadOwned, type EditOutput } from "@/lib/tools/shared";
import { normalizeLanguage } from "@/modules/chat/code-languages";
import { applyEdits, rewriteSelection } from "./document";
import { createCodeInput, createDocumentInput, editDocumentInput, rewriteSelectionInput } from "./schemas";

/** Tool outputs, as the client sees them in message parts. */
export type CreateDocumentOutput = { artifactId: string; title: string; versionNo: number };
export type CreateCodeOutput = { artifactId: string; title: string; language: string; versionNo: number };
/** The tools the Chat module adds to a chat turn, bound to one conversation. */
export function chatTools(store: ArtifactStore, conversationId: string) {
  return {
    create_document: tool({
      description: "Create a new Markdown document artifact and open it in the canvas.",
      inputSchema: createDocumentInput,
      execute: async ({ title, markdown }): Promise<CreateDocumentOutput> => {
        const { id, versionNo } = await store.createArtifact({
          conversationId,
          kind: "document",
          title,
          content: markdown,
          author: "ai",
        });
        return { artifactId: id, title, versionNo };
      },
    }),

    create_code: tool({
      description: "Create a new code artifact (a program, script or source file) and open it in the code canvas.",
      inputSchema: createCodeInput,
      execute: async ({ title, language, code }): Promise<CreateCodeOutput> => {
        const lang = normalizeLanguage(language);
        const { id, versionNo } = await store.createArtifact({
          conversationId,
          kind: "code",
          title,
          content: code,
          author: "ai",
          language: lang,
        });
        return { artifactId: id, title, language: lang, versionNo };
      },
    }),

    edit_document: tool({
      description:
        "Edit an existing document or code artifact with exact find/replace pairs. The whole call fails if any find text is not found exactly once.",
      inputSchema: editDocumentInput,
      execute: async ({ artifact_id, edits }): Promise<EditOutput> => {
        const artifact = await loadOwned(store, conversationId, artifact_id, ["document", "code"]);
        const next = applyEdits(currentContent(artifact), edits);
        const version = await store.addVersion(artifact.id, next, "ai");
        return { artifactId: artifact.id, versionNo: version.versionNo };
      },
    }),
  };
}

/**
 * The highlight-to-edit / quick-action tool, bound to one document and its selection
 * (null: the whole document). The model sends only the replacement text.
 */
export function rewriteTools(store: ArtifactStore, artifactId: string, selection: string | null) {
  return {
    rewrite_selection: tool({
      description: "Replace the selected passage (or the whole document, if nothing is selected) with rewritten text.",
      inputSchema: rewriteSelectionInput,
      execute: async ({ replacement }): Promise<EditOutput> => {
        const artifact = await store.getArtifact(artifactId);
        if (!artifact || (artifact.kind !== "document" && artifact.kind !== "code"))
          throw new ToolError("Document not found.");
        const next =
          selection === null ? replacement : rewriteSelection(currentContent(artifact), selection, replacement);
        const version = await store.addVersion(artifactId, next, "ai");
        return { artifactId, versionNo: version.versionNo };
      },
    }),
  };
}
