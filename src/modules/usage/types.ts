/** Why a section could not be read (docs/E2E_TESTS.md §8.2). */
export type ErrorCode = "key_rejected" | "no_permission" | "rate_limited" | "unreachable" | "provider_error";

/** One part of the Usage page: read, waiting for a management key, or failed. */
export type Section<T> =
  | { status: "ok"; readAt: string; data: T }
  | { status: "setup" }
  | { status: "error"; readAt: string; code: ErrorCode; message: string };

/** What OpenRouter reports about the app key. Amounts are dollars. */
export type KeyData = {
  /** The masked label OpenRouter returns, never the key. */
  label: string;
  /** A window OpenRouter did not report is null, and the page leaves it out. */
  spend: { today: number | null; week: number | null; month: number | null; total: number };
  /** Null for a key with no limit. */
  limit: { usd: number; remaining: number | null; reset: string | null } | null;
  /** Free-model requests today (UTC), or null when OpenRouter does not report them. */
  freeRequests: { used: number; limit: number } | null;
  expiresAt: string | null;
};

export type BalanceLevel = "ok" | "low" | "empty";

export type BalanceData = {
  bought: number;
  used: number;
  remaining: number;
  level: BalanceLevel;
  /** `LOW_BALANCE_USD`: below it the level is `low`. */
  lowLine: number;
  /** Whole days the balance lasts at the pace of the last 7 completed days, or null when that cannot be said. */
  runwayDays: number | null;
};

export type Sums = { usd: number; requests: number; promptTokens: number; completionTokens: number };

export type ModelSpend = { model: string } & Sums;

/** The last 30 completed UTC days. */
export type ActivityData = {
  from: string;
  to: string;
  /** Thirty entries, oldest first. A day with no spend has 0. */
  days: { date: string; usd: number }[];
  /** Highest cost first. */
  models: ModelSpend[];
  total: Sums;
};

/** The body of GET /api/usage. */
export type UsageReport = {
  key: Section<KeyData>;
  balance: Section<BalanceData>;
  activity: Section<ActivityData>;
};
