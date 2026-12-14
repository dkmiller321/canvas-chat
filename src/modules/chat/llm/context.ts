import { instructionsForChat } from "@/modules";
import type { ElementSummary } from "@/modules/diagrams/scene";
import { CLOSING_RULES, INTRO } from "./instructions";

/** Artifact state included in the model's instructions on every turn (PRD A5). */

export type ArtifactListing = { id: string; kind: "document" | "diagram" | "code"; title: string; version: number };

export type OpenArtifact =
  | (ArtifactListing & { kind: "document"; content: string })
  | (ArtifactListing & { kind: "code"; language: string; content: string })
  | (ArtifactListing & { kind: "diagram"; elements: ElementSummary[] });

export type ArtifactContext = { artifacts: ArtifactListing[]; open: OpenArtifact | null };

/**
 * The instructions of a chat turn. Each module that adds tools to chat also adds its
 * rules and guides (PRD MOD8), so a module's tools never arrive without their manual.
 */
export function buildInstructions(ctx: ArtifactContext, parts = instructionsForChat()): string {
  return [
    INTRO,
    [...parts.rules, ...CLOSING_RULES].join("\n"),
    ...parts.guides,
    `<artifacts>\n${JSON.stringify(ctx.artifacts)}\n</artifacts>`,
    `<open_artifact>\n${JSON.stringify(ctx.open)}\n</open_artifact>`,
  ].join("\n\n");
}

/** Inverse of buildInstructions; used by the mock model, which reads the same context a real model gets. */
export function parseArtifactContext(instructions: string): ArtifactContext {
  const grab = (tag: string) => instructions.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))?.[1];
  const artifacts = grab("artifacts");
  const open = grab("open_artifact");
  return {
    artifacts: artifacts ? (JSON.parse(artifacts) as ArtifactListing[]) : [],
    open: open ? (JSON.parse(open) as OpenArtifact | null) : null,
  };
}
