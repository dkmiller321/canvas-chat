import type { ErrorCode } from "./types";

/** OpenRouter's answer about the app key (GET /api/v1/key). Amounts are dollars. */
export type KeyAnswer = {
  label: string;
  usage: number;
  usageDaily: number | null;
  usageWeekly: number | null;
  usageMonthly: number | null;
  limit: number | null;
  limitRemaining: number | null;
  limitReset: string | null;
  freeRequests: { used: number; limit: number } | null;
  expiresAt: string | null;
};

/** The account's credits (GET /api/v1/credits). */
export type CreditsAnswer = { bought: number; used: number };

/** One row of the activity (GET /api/v1/activity): a day, a model and a provider. */
export type ActivityRow = {
  /** A UTC date, YYYY-MM-DD. */
  date: string;
  model: string;
  usd: number;
  requests: number;
  promptTokens: number;
  completionTokens: number;
};

/**
 * The owner's OpenRouter account, as the Usage module reads it. The real one calls
 * OpenRouter; with MOCK_LLM=1 a scripted fake stands in (docs/E2E_TESTS.md §8.4).
 * Every method only reads (PRD T6).
 */
export type Account = {
  /** False when there is no management key. The credits and the activity are then never called. */
  hasManagementKey: boolean;
  key: () => Promise<KeyAnswer>;
  credits: () => Promise<CreditsAnswer>;
  activity: () => Promise<ActivityRow[]>;
};

/** Which key a call was made with. */
export type KeyRole = "app" | "management";

/** A read that failed in a way the page explains (PRD T7). Anything else is a bug and is not caught. */
export class AccountError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AccountError";
    this.code = code;
  }
}

/**
 * The sentences shown for a failed read. They are written here and never taken from
 * OpenRouter's answer, so no message can carry a key (PRD T6).
 */
export function accountError(code: ErrorCode, role: KeyRole, status?: number): AccountError {
  return new AccountError(code, sentence(code, role, status));
}

function sentence(code: ErrorCode, role: KeyRole, status?: number): string {
  switch (code) {
    case "key_rejected":
      return role === "app"
        ? "OpenRouter rejected the app key. Check OPENROUTER_API_KEY."
        : "OpenRouter rejected the management key. Check OPENROUTER_MANAGER_KEY, which may have expired.";
    case "no_permission":
      return role === "app"
        ? "OpenRouter did not let the app key read its own usage."
        : "OpenRouter did not let this key read the account. OPENROUTER_MANAGER_KEY must hold a management key; read-only access is enough.";
    case "rate_limited":
      return "OpenRouter is limiting how often this is read. Try Refresh in a minute.";
    case "unreachable":
      return "OpenRouter did not answer. Check the connection, then try Refresh.";
    case "provider_error":
      return status === undefined
        ? "OpenRouter's answer could not be read. Try Refresh in a minute."
        : `OpenRouter answered with an error (${status}). Try Refresh in a minute.`;
  }
}
