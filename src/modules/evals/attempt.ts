import {
  AISDKError,
  APICallError,
  RetryError,
  ToolChoiceViolationError,
  generateText,
  type LanguageModel,
  type ProviderMetadata,
  type StepResult,
  type ToolSet,
} from "ai";
import type { ArtifactStore } from "@/lib/artifacts";
import { toolSucceeded, withDeadline } from "@/lib/llm/call-limits";
import { CHAT_DEADLINE_MS, REWRITE_DEADLINE_MS, chatCall, rewriteCall, titleCall } from "@/modules/chat/llm/calls";
import { DIAGRAM_REWRITE_DEADLINE_MS, diagramRewriteCall } from "@/modules/diagrams/rewrite";
import { EVAL_ARTIFACT_ID, EVAL_CONVERSATION_ID, type EvalCase, type EvalGroup, type Outcome, type Step } from "./case";
import { createMemoryStore } from "./memory-store";

/** One attempt, scored (PRD M4). `firstTry` is set on a pass: true when the first model call was enough. */
export type AttemptResult = {
  outcome: "pass" | "fail" | "not_run";
  failedCheck: string | null;
  reason: string | null;
  firstTry: boolean | null;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  /** What the provider reported for the attempt's calls, in dollars. */
  cost: number;
  transcript: Step[];
};

type Options = Parameters<typeof generateText>[0];
type Call = Pick<
  Options,
  "instructions" | "tools" | "toolChoice" | "stopWhen" | "maxOutputTokens" | "providerOptions"
> & { prompt: string };

/** A case's starting state, in a store that exists only for this attempt (M3). */
export function seedStore(c: EvalCase) {
  return createMemoryStore(c.start ? [{ id: EVAL_ARTIFACT_ID, conversationId: EVAL_CONVERSATION_ID, ...c.start }] : []);
}

/**
 * The model call a case makes, from the live feature's own builder (M2). The one
 * difference: a chat attempt stops once a tool call has worked, because its checks
 * are then decided and the closing remark would be a paid call that proves nothing.
 */
export async function buildCall(
  store: ArtifactStore,
  group: EvalGroup,
  c: EvalCase,
): Promise<{ call: Call; deadlineMs: number }> {
  const start = c.start ? { id: EVAL_ARTIFACT_ID, ...c.start } : null;
  switch (group.call) {
    case "chat": {
      const call = await chatCall(store, EVAL_CONVERSATION_ID, start?.id ?? null);
      return {
        call: { ...call, prompt: c.request, stopWhen: [call.stopWhen, toolSucceeded] },
        deadlineMs: CHAT_DEADLINE_MS,
      };
    }
    case "rewrite": {
      if (!start || start.kind === "diagram") throw new Error(`${c.id} needs a document or code to rewrite`);
      const request = { instruction: c.request, selectedText: c.selection ?? null };
      return { call: rewriteCall(store, { ...start, kind: start.kind }, request), deadlineMs: REWRITE_DEADLINE_MS };
    }
    case "diagram-rewrite": {
      if (!start || !c.selectedIds) throw new Error(`${c.id} needs a diagram and selected shapes`);
      const request = { instruction: c.request, selectedIds: c.selectedIds };
      return { call: diagramRewriteCall(store, start, request), deadlineMs: DIAGRAM_REWRITE_DEADLINE_MS };
    }
    case "title":
      return { call: titleCall(c.request), deadlineMs: CHAT_DEADLINE_MS };
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What one model call sent: its text, and each tool call with the result or error the app answered. */
function traceOf(step: StepResult<ToolSet>): Step {
  return {
    text: step.text,
    toolCalls: step.toolCalls.map((call) => {
      const answer = step.content.find(
        (p) => (p.type === "tool-result" || p.type === "tool-error") && p.toolCallId === call.toolCallId,
      );
      return {
        tool: call.toolName,
        input: call.input,
        ...(answer?.type === "tool-result" ? { output: answer.output } : {}),
        ...(answer?.type === "tool-error" ? { error: message(answer.error) } : {}),
      };
    }),
  };
}

/** The cost OpenRouter reports for a call (usage accounting), in dollars. */
function costOf(metadata: ProviderMetadata | undefined): number {
  const cost = (metadata?.openrouter as { usage?: { cost?: unknown } } | undefined)?.usage?.cost;
  return typeof cost === "number" ? cost : 0;
}

/** The text of a reply that came without the tool call its feature requires. */
const textOf = (reply: ToolChoiceViolationError) =>
  reply.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");

/**
 * A failed call, as an outcome. A cancel, a rate limit or a provider fault is not
 * the model's answer, so the attempt is "not run". Running out of the feature's
 * time is a fail, as it is for a user. Anything else is a bug, and is thrown.
 */
function failure(
  error: unknown,
  cancel: AbortSignal,
  deadlineMs: number,
): Pick<AttemptResult, "outcome" | "failedCheck" | "reason"> {
  if (cancel.aborted) return { outcome: "not_run", failedCheck: null, reason: "The run was cancelled." };
  if (error instanceof DOMException && error.name === "TimeoutError") {
    const reason = `No answer within ${Math.round(deadlineMs / 1000)} s, the limit of this feature.`;
    return { outcome: "fail", failedCheck: "deadline", reason };
  }
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (APICallError.isInstance(cause)) {
    const reason =
      cause.statusCode === 429
        ? "The provider's rate limit was reached, also on a retry."
        : `The provider failed${cause.statusCode ? ` (HTTP ${cause.statusCode})` : ""}: ${cause.message}`;
    return { outcome: "not_run", failedCheck: null, reason };
  }
  if (AISDKError.isInstance(cause)) {
    return {
      outcome: "not_run",
      failedCheck: null,
      reason: `The provider's reply could not be read: ${cause.message}`,
    };
  }
  throw error;
}

/** Run one case once on one model, in a sandbox, and score it with the case's checks. */
export async function runAttempt(
  model: LanguageModel,
  group: EvalGroup,
  c: EvalCase,
  cancel: AbortSignal,
): Promise<AttemptResult> {
  const store = seedStore(c);
  const { call, deadlineMs } = await buildCall(store, group, c);
  const steps: Step[] = [];
  const spent = { inputTokens: 0, outputTokens: 0, cost: 0 };
  const started = performance.now();

  const error: unknown = await generateText({
    model,
    ...call,
    // One retry for a rate limit or a provider fault; if it persists the attempt is "not run" (PRD scoring).
    maxRetries: 1,
    abortSignal: withDeadline(cancel, deadlineMs),
    // Counted per model call, so a call is charged for even when its reply cannot be used.
    onLanguageModelCallEnd: (reply) => {
      spent.inputTokens += reply.usage.inputTokens ?? 0;
      spent.outputTokens += reply.usage.outputTokens ?? 0;
      spent.cost += costOf(reply.providerMetadata);
    },
    // Collected per step, so a call that fails later still shows what came before.
    onStepEnd: (step) => {
      steps.push(traceOf(step));
    },
  }).then(
    () => null,
    (e: unknown) => e ?? new Error("The model call failed without an error"),
  );

  // A reply without the tool call the feature requires is the model's answer, not a fault
  // (PRD scoring): it is shown, and goes to the checks, where "the tool was called" fails it.
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  const noToolCall = !cancel.aborted && ToolChoiceViolationError.isInstance(cause) ? cause : null;
  if (noToolCall) steps.push({ text: textOf(noToolCall), toolCalls: [] });

  const measured = { durationMs: Math.round(performance.now() - started), ...spent, transcript: steps };
  if (error && !noToolCall) return { ...failure(error, cancel, deadlineMs), firstTry: null, ...measured };

  const outcome: Outcome = {
    steps,
    after: c.start ? ((await store.getArtifact(EVAL_ARTIFACT_ID))?.currentVersion?.content ?? null) : null,
    created: store.artifacts().filter((a) => a.id !== EVAL_ARTIFACT_ID),
  };
  for (const check of c.checks) {
    const reason = check.test(outcome);
    if (reason) return { outcome: "fail", failedCheck: check.name, reason, firstTry: null, ...measured };
  }
  return { outcome: "pass", failedCheck: null, reason: null, firstTry: steps.length === 1, ...measured };
}
