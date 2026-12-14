import type { ArtifactDto, ArtifactKind } from "@/lib/artifacts";

/** The pieces a suite is made of (PRD Addendum C). Cases are code: no user data is ever part of one. */

export const GROUP_IDS = [
  "chat-answer",
  "create-document",
  "edit-document",
  "rewrite-selection",
  "quick-actions",
  "title",
  "create-code",
  "create-diagram",
  "edit-diagram",
  "edit-selected-shapes",
] as const;
export type GroupId = (typeof GROUP_IDS)[number];

/** Groups whose passes are split into "first try" and "after a retry" (M12). */
export const EDIT_GROUPS: readonly GroupId[] = [
  "edit-document",
  "rewrite-selection",
  "edit-diagram",
  "edit-selected-shapes",
];

/** The conversation an attempt runs in, and the artifact it starts with. Both exist only in memory. */
export const EVAL_CONVERSATION_ID = "5b1f0c9e-2a7d-4e63-9c41-8d3e6f7a1b20";
export const EVAL_ARTIFACT_ID = "3f2b8c1e-5d47-4a9b-9e60-7c1d2f4a8b35";

export type ToolCall = { tool: string; input: unknown; output?: unknown; error?: string };
/** One model call: what it said and which tools it called, with each call's result or error. */
export type Step = { text: string; toolCalls: ToolCall[] };

/** What an attempt left behind, for the checks. */
export type Outcome = {
  steps: Step[];
  /** The starting artifact's content after the attempt; null when the case starts from nothing. */
  after: string | null;
  /** Artifacts the model created. */
  created: ArtifactDto[];
};

/** A code check (M4). `test` returns null when it holds, else the reason shown to the user. */
export type Check = { name: string; test(outcome: Outcome): string | null };

/** A model's reply to a case: text, or one tool call. */
export type Answer = { text: string } | { tool: string; input: Record<string, unknown> };

export type Start = { kind: ArtifactKind; title: string; content: string; language?: string };

export type EvalCase = {
  /** `<group id>/<name>`, so a stored result still names its group after the suite changes. */
  id: string;
  /** The user's message, instruction or first message. */
  request: string;
  start?: Start;
  /** Rewrite groups: the selected passage, or null for the whole document. */
  selection?: string | null;
  /** Edit selected shapes: the selected element ids. */
  selectedIds?: string[];
  /** Run in order; the first one that fails is the attempt's failed check. */
  checks: Check[];
  /** A known-good reply. The mock model sends it (script S30), and a unit test holds it to the checks. */
  reference: Answer;
};

export type EvalGroup = {
  id: GroupId;
  name: string;
  /** Which setting the group informs: the default model or the cheaper task model. */
  role: "main" | "task";
  /** The live call the group's cases go through. */
  call: "chat" | "rewrite" | "diagram-rewrite" | "title";
  cases: EvalCase[];
};

export const groupOfCase = (caseId: string): string => caseId.slice(0, caseId.indexOf("/"));
