import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { rewriteInstructions, rewritePrompt } from "../rewrite";
import type { TextProvider } from "../types";

const TIMEOUT_MS = 30_000;

/** The cost OpenRouter reports for a call (usage accounting), in dollars. */
function costOf(metadata: Record<string, unknown> | undefined): number | null {
  const cost = (metadata?.openrouter as { usage?: { cost?: unknown } } | undefined)?.usage?.cost;
  return typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null;
}

/**
 * The prompt rewrite on the task model, through the AI SDK like every other text call
 * of the app. Usage accounting is on, so the call reports what it cost (V12).
 */
export function createOpenRouterText(config: { apiKey: string; clipSeconds: number }): TextProvider {
  return {
    async rewrite({ clip, model, preset, hasPicture, signal }) {
      const reply = await generateText({
        model: createOpenRouter({ apiKey: config.apiKey }).chat(model, { usage: { include: true } }),
        instructions: rewriteInstructions(config.clipSeconds, hasPicture),
        prompt: rewritePrompt(clip.idea, preset),
        maxOutputTokens: 800,
        // A reasoning model would spend the budget thinking and never write the prompts.
        providerOptions: { openrouter: { reasoning: { enabled: false, effort: "none" } } },
        abortSignal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      return { text: reply.text, costUsd: costOf(reply.providerMetadata) };
    },
  };
}
