import { stepCountIs } from "ai";
import type { ArtifactStore } from "@/lib/artifacts";
import { oneRetry } from "@/lib/llm/call-limits";
import { rewriteTools } from "@/modules/chat/tools";
import { toolsForChat } from "@/modules";
import { loadArtifactContext } from "./artifact-context";
import { buildInstructions } from "./context";
import { CODE_REWRITE_INSTRUCTIONS, REWRITE_INSTRUCTIONS, buildRewriteMessage } from "./rewrite-prompt";
import { TITLE_INSTRUCTIONS } from "./title";

/**
 * Every model call the Chat module makes, minus the model and the abort signal.
 * The routes and the eval runner both build their calls here, so an eval tests
 * exactly what a user gets (PRD M2).
 */

/** The chat route's `maxDuration`, which is also what bounds the title call. */
export const CHAT_DEADLINE_MS = 300_000;
/** A rewrite may return a whole long document, so it gets longer than a shape edit. */
export const REWRITE_DEADLINE_MS = 110_000;
/** A chat turn may take a few tool steps, e.g. a failed edit and its retry, then the closing remark. */
const chatSteps = stepCountIs(5);

/** A chat turn (C1): the agent sees the conversation's artifacts and may call any tool a module adds to chat. */
export async function chatCall(store: ArtifactStore, conversationId: string, openArtifactId: string | null) {
  return {
    instructions: buildInstructions(await loadArtifactContext(store, conversationId, openArtifactId)),
    tools: toolsForChat(store, conversationId),
    stopWhen: chatSteps,
  };
}

/** Highlight-to-edit and quick actions (D5, D6). `selectedText` null means the whole document. */
export function rewriteCall(
  store: ArtifactStore,
  artifact: { id: string; kind: "document" | "code"; content: string },
  request: { instruction: string; selectedText: string | null },
) {
  return {
    instructions: artifact.kind === "code" ? CODE_REWRITE_INSTRUCTIONS : REWRITE_INSTRUCTIONS,
    prompt: buildRewriteMessage({
      artifactId: artifact.id,
      instruction: request.instruction,
      selectedText: request.selectedText ?? artifact.content,
      document: artifact.content,
    }),
    tools: rewriteTools(store, artifact.id, request.selectedText),
    toolChoice: { type: "tool", toolName: "rewrite_selection" } as const,
    stopWhen: oneRetry,
  };
}

/** A conversation title from its first message (C5). */
export function titleCall(firstMessage: string) {
  return {
    instructions: TITLE_INSTRUCTIONS,
    prompt: firstMessage.slice(0, 2000),
    maxOutputTokens: 30,
    // A reasoning model would spend the whole budget thinking and never write the title.
    providerOptions: { openrouter: { reasoning: { enabled: false, effort: "none" } } },
  };
}
