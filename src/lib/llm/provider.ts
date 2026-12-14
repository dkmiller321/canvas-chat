import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { env } from "@/lib/env";
import { createEvalMockModel, type MockEvalTarget } from "./eval-mock";
import { createMockModel } from "./mock";

/** The model for a request: the scripted mock when MOCK_LLM=1, otherwise OpenRouter. */
export function getModel(modelId: string): LanguageModel {
  const e = env();
  if (!e.allowedModels.includes(modelId)) throw new Error(`Model not allowed: ${modelId}`);
  if (e.mockLlm) return createMockModel(modelId);
  return createOpenRouter({ apiKey: e.openRouterApiKey }).chat(modelId);
}

/**
 * The model for one eval attempt. Any id is accepted here, because a run checks
 * every model against the catalogue before it starts (PRD M6). Usage accounting
 * is on, so each call reports what it cost. The mock is told which case it answers.
 */
export function getEvalModel(modelId: string, target: MockEvalTarget): LanguageModel {
  const e = env();
  if (e.mockLlm) return createEvalMockModel(modelId, target);
  return createOpenRouter({ apiKey: e.openRouterApiKey }).chat(modelId, { usage: { include: true } });
}
