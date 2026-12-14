import { APICallError, type LanguageModelV4, type LanguageModelV4Content } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { Answer, GroupId } from "@/modules/evals/case";
import { EVAL_ARTIFACT_ID } from "@/modules/evals/case";
import { sleep } from "@/lib/llm/mock";

/**
 * The mock model inside an eval run (docs/E2E_TESTS.md §6.1 and §6.4). It is told
 * which case it is answering, so its scripts never match on message text.
 */

/** The fixed model list for MOCK_LLM=1: nothing is fetched from OpenRouter. */
export const MOCK_EVAL_MODELS: Record<string, { supportsTools: boolean }> = {
  "mock/alpha": { supportsTools: true },
  "mock/beta": { supportsTools: true },
  "mock/gamma": { supportsTools: true },
  "mock/delta": { supportsTools: true },
  "mock/no-tools": { supportsTools: false },
};
/** Dollars per million tokens, the same for every mock model. */
export const MOCK_EVAL_PRICE = { input: 1, output: 5 };

const USAGE = {
  inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 200, text: 200, reasoning: 0 },
};
/** mock/gamma is slow and costs far more than its estimate, to exercise cancel and the spending cap. */
const timing = (modelId: string) =>
  modelId === "mock/gamma" ? { delayMs: 1000, cost: 0.25 } : { delayMs: 100, cost: 0.002 };

/** The case a mock model is answering: its group, its position in the group, and its reference answer. */
export type MockEvalTarget = { group: GroupId; index: number; reference: Answer };

const BAD_EDIT: Answer = {
  tool: "edit_document",
  input: { artifact_id: EVAL_ARTIFACT_ID, edits: [{ find: "TEXT THAT DOES NOT EXIST", replace: "x" }] },
};

/** Scripts S31–S36, for mock/beta only. Keyed by group and position; `afterTool` is true on a retry. */
const BETA_SCRIPTS: Record<string, (afterTool: boolean, reference: Answer) => Answer | "rate-limited"> = {
  "edit-document/0": (afterTool, reference) => (afterTool ? reference : BAD_EDIT),
  "edit-document/1": () => BAD_EDIT,
  "create-diagram/0": () => ({
    tool: "create_diagram",
    input: { title: "Broken", mermaid: "flowchart LR\n  A[Start] -->" },
  }),
  "edit-selected-shapes/0": () => ({
    tool: "update_diagram",
    input: { artifact_id: EVAL_ARTIFACT_ID, operations: [{ op: "preset", preset: "monochrome" }] },
  }),
  "chat-answer/0": () => ({ tool: "create_document", input: { title: "Answer", markdown: "# Answer\n\nSee above." } }),
  "title/0": () => "rate-limited",
};

/** What the mock sends for one call: the reference answer (S30) unless a mock/beta script applies. */
export function planEvalReply(modelId: string, target: MockEvalTarget, afterTool: boolean): Answer | "rate-limited" {
  const script = modelId === "mock/beta" ? BETA_SCRIPTS[`${target.group}/${target.index}`] : undefined;
  return script ? script(afterTool, target.reference) : target.reference;
}

export function createEvalMockModel(modelId: string, target: MockEvalTarget): LanguageModelV4 {
  const { delayMs, cost } = timing(modelId);
  return new MockLanguageModelV4({
    provider: "mock",
    modelId,
    doGenerate: async (options) => {
      await sleep(delayMs, options.abortSignal);
      const reply = planEvalReply(modelId, target, options.prompt.at(-1)?.role === "tool");
      if (reply === "rate-limited") {
        throw new APICallError({
          message: "Rate limit exceeded",
          url: "mock://chat/completions",
          requestBodyValues: {},
          statusCode: 429,
          isRetryable: true,
        });
      }
      const content: LanguageModelV4Content[] =
        "text" in reply
          ? [{ type: "text", text: reply.text }]
          : [
              {
                type: "tool-call",
                toolCallId: `mock-${crypto.randomUUID()}`,
                toolName: reply.tool,
                input: JSON.stringify(reply.input),
              },
            ];
      return {
        content,
        finishReason: "text" in reply ? { unified: "stop", raw: "stop" } : { unified: "tool-calls", raw: "tool-calls" },
        usage: USAGE,
        // The same place the OpenRouter provider reports the cost of a call.
        providerMetadata: { openrouter: { usage: { cost } } },
        warnings: [],
      };
    },
  });
}
