import { z } from "zod";

/** Input schemas for Chat's tools. Shared by the tool definitions, the mock model and the unit tests. */

export const createDocumentInput = z.object({
  title: z.string().min(1).describe("Short document title"),
  markdown: z.string().describe("Full document body in Markdown"),
});

export const createCodeInput = z.object({
  title: z.string().min(1).describe("Short title, e.g. the program's name"),
  language: z.string().min(1).describe("Language id, e.g. python, typescript, javascript, go, rust, sql"),
  code: z.string().describe("The full source code"),
});

export const editDocumentInput = z.object({
  artifact_id: z.string().describe("Id of the document or code artifact to edit"),
  edits: z
    .array(
      z.object({
        find: z.string().min(1).describe("Exact text currently in the document, copied verbatim"),
        replace: z.string().describe("Replacement text"),
      }),
    )
    .min(1)
    .describe("Targeted find-and-replace edits, applied in order. Every find must match exactly."),
});

/** The selection is bound on the server, so the model only writes the replacement (never re-types the passage). */
export const rewriteSelectionInput = z.object({
  replacement: z.string().describe("Markdown (or code) that replaces the selection"),
});

export type CreateDocumentInput = z.infer<typeof createDocumentInput>;
export type CreateCodeInput = z.infer<typeof createCodeInput>;
export type EditDocumentInput = z.infer<typeof editDocumentInput>;
export type RewriteSelectionInput = z.infer<typeof rewriteSelectionInput>;

export const TOOL_NAMES = {
  createDocument: "create_document",
  createCode: "create_code",
  editDocument: "edit_document",
  rewriteSelection: "rewrite_selection",
} as const;
