import { z } from "zod";
import { accountError, type Account, type ActivityRow, type CreditsAnswer, type KeyAnswer } from "./account";
import { utcDay } from "./report";

/**
 * The scripted account that stands in for OpenRouter while MOCK_LLM=1. Its numbers are
 * the contract of docs/E2E_TESTS.md §8.4. It never fetches.
 */

export const ACCOUNT_SCRIPTS = [
  "default",
  "no-management-key",
  "low-balance",
  "negative-balance",
  "key-limit",
  "management-forbidden",
  "key-rejected",
  "rate-limited",
  "unreachable",
  "quiet",
] as const;

export type AccountScript = (typeof ACCOUNT_SCRIPTS)[number];

/** The body of POST /api/test/usage/account. */
export const accountRequest = z.object({ script: z.enum(ACCOUNT_SCRIPTS) });

export type MockCalls = { key: number; credits: number; activity: number };

type MockState = { script: AccountScript; calls: MockCalls };

// On globalThis because Next bundles each route separately: the test routes and the page share one account.
const holder = globalThis as typeof globalThis & { __usageMockState?: MockState };

const state = () => (holder.__usageMockState ??= { script: "default", calls: { key: 0, credits: 0, activity: 0 } });

export function pickScript(script: AccountScript) {
  state().script = script;
}

/** How many calls each endpoint has received since the last reset. A failed call counts. */
export const mockCalls = (): MockCalls => ({ ...state().calls });

/** Test reset: the default script, and no calls. */
export function resetMock() {
  holder.__usageMockState = undefined;
}

const KEY: KeyAnswer = {
  label: "sk-or-v1-moc...key",
  usage: 41.5,
  usageDaily: 0.42,
  usageWeekly: 3.1,
  usageMonthly: 9.87,
  limit: null,
  limitRemaining: null,
  limitReset: null,
  freeRequests: { used: 12, limit: 1000 },
  expiresAt: null,
};

const LIMITED_KEY: KeyAnswer = {
  ...KEY,
  limit: 20,
  limitRemaining: 10.13,
  limitReset: "monthly",
  expiresAt: "2027-06-30T00:00:00.000Z",
};

const BOUGHT = 50;
const USED: Partial<Record<AccountScript, number>> = { "low-balance": 48.5, "negative-balance": 50.25 };
const USED_BY_DEFAULT = 37.66;

type Row = Omit<ActivityRow, "date"> & { daysAgo: number };

const row = (daysAgo: number, model: string, usd: number, requests: number, tokens: [number, number]): Row => ({
  daysAgo,
  model,
  usd,
  requests,
  promptTokens: tokens[0],
  completionTokens: tokens[1],
});

/** Two rows share a day and a model, from two providers, so the sums by model have something to add up. */
const ROWS: Row[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map((daysAgo) => row(daysAgo, "mock/alpha", 0.3, 10, [10_000, 2_000])),
  row(2, "mock/video", 0.7, 1, [0, 0]),
  row(5, "mock/video", 0.7, 1, [0, 0]),
  row(10, "mock/beta", 0.15, 3, [3_000, 600]),
  row(10, "mock/beta", 0.1, 2, [2_000, 400]),
  row(20, "mock/beta", 0.25, 5, [5_000, 1_000]),
];

export function mockAccount(now: () => Date = () => new Date()): Account {
  const mock = state();
  const { script } = mock;
  const down = script === "unreachable";

  return {
    hasManagementKey: script !== "no-management-key",

    async key() {
      mock.calls.key += 1;
      if (down) throw accountError("unreachable", "app");
      if (script === "key-rejected") throw accountError("key_rejected", "app");
      return script === "key-limit" ? LIMITED_KEY : KEY;
    },

    async credits(): Promise<CreditsAnswer> {
      mock.calls.credits += 1;
      if (down) throw accountError("unreachable", "management");
      if (script === "management-forbidden") throw accountError("no_permission", "management");
      return { bought: BOUGHT, used: USED[script] ?? USED_BY_DEFAULT };
    },

    async activity(): Promise<ActivityRow[]> {
      mock.calls.activity += 1;
      if (down) throw accountError("unreachable", "management");
      if (script === "management-forbidden") throw accountError("no_permission", "management");
      if (script === "rate-limited") throw accountError("rate_limited", "management");
      if (script === "quiet") return [];
      const today = now();
      return ROWS.map(({ daysAgo, ...rest }) => ({ date: utcDay(today, daysAgo), ...rest }));
    },
  };
}
