import { DIAGRAM_EMBED_RE, diagramIds } from "@/modules/diagrams/embed";
import { renderDiagrams } from "@/modules/diagrams/export-images";
import { markdownToDocx } from "./docx";
import { markdownToPdf } from "./pdf";

export type DocumentFormat = "md" | "pdf" | "docx";

/**
 * A document as a file (E1, E2). Embedded diagrams (E4) are drawn by the export browser
 * and inlined, so each file stands alone.
 */
export async function exportDocument(markdown: string, title: string, format: DocumentFormat) {
  const diagrams = await renderDiagrams(diagramIds(markdown));
  if (format === "pdf") return markdownToPdf(markdown, title, diagrams);
  if (format === "docx") return markdownToDocx(markdown, title, diagrams);
  return markdown.replace(DIAGRAM_EMBED_RE, (whole, embedTitle: string, id: string) => {
    const image = diagrams.get(id);
    return image ? `![${embedTitle}](data:image/svg+xml;base64,${Buffer.from(image.svg).toString("base64")})` : whole;
  });
}
