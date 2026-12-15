import { AccountError, type Account } from "./account";
import { activityData, balanceData, keyData } from "./report";
import type { ErrorCode, Section, UsageReport } from "./types";

/** An answer from OpenRouter is kept this long, so reloading the page calls nothing (PRD T8). */
export const KEEP_MS = 60_000;

type Endpoint = "key" | "credits" | "activity";

/** One call's result. A failure the page explains is kept like an answer; a bug is not caught. */
type Outcome<T> = { readAt: Date } & ({ ok: true; value: T } | { ok: false; code: ErrorCode; message: string });

export type ReaderDeps = {
  /** Asked on every report, so the mock's script can change what it is. */
  account: () => Account;
  lowLine: number;
  now?: () => Date;
  keepMs?: number;
};

function section<T, D>(outcome: Outcome<T>, data: (value: T) => D): Section<D> {
  const readAt = outcome.readAt.toISOString();
  return outcome.ok
    ? { status: "ok", readAt, data: data(outcome.value) }
    : { status: "error", readAt, code: outcome.code, message: outcome.message };
}

/**
 * Reads the account for the Usage page. Each of OpenRouter's endpoints has its own kept
 * answer and at most one call in flight, and each section fails on its own (PRD T7, T8).
 */
export function usageReader({ account, lowLine, now = () => new Date(), keepMs = KEEP_MS }: ReaderDeps) {
  const kept = new Map<Endpoint, Outcome<unknown>>();
  const flying = new Map<Endpoint, Promise<Outcome<unknown>>>();

  function read<T>(endpoint: Endpoint, call: () => Promise<T>, refresh: boolean): Promise<Outcome<T>> {
    const held = kept.get(endpoint) as Outcome<T> | undefined;
    if (!refresh && held && now().getTime() - held.readAt.getTime() < keepMs) return Promise.resolve(held);

    // A request that arrives while a call is in flight shares it: its answer is as fresh as any.
    const inFlight = flying.get(endpoint) as Promise<Outcome<T>> | undefined;
    if (inFlight) return inFlight;

    const started = call()
      .then(
        (value): Outcome<T> => ({ ok: true, value, readAt: now() }),
        (error: unknown): Outcome<T> => {
          if (!(error instanceof AccountError)) throw error;
          return { ok: false, code: error.code, message: error.message, readAt: now() };
        },
      )
      .then((outcome) => {
        kept.set(endpoint, outcome);
        return outcome;
      })
      .finally(() => flying.delete(endpoint));
    flying.set(endpoint, started);
    return started;
  }

  return {
    /** The three sections. `refresh` reads every endpoint again, whatever is kept. */
    async report({ refresh = false }: { refresh?: boolean } = {}): Promise<UsageReport> {
      const from = account();
      if (!from.hasManagementKey) {
        const key = await read("key", () => from.key(), refresh);
        return { key: section(key, keyData), balance: { status: "setup" }, activity: { status: "setup" } };
      }
      const [key, credits, rows] = await Promise.all([
        read("key", () => from.key(), refresh),
        read("credits", () => from.credits(), refresh),
        read("activity", () => from.activity(), refresh),
      ]);
      // The 30 days end on the day before the activity was read.
      const activity = section(rows, (value) => activityData(value, rows.readAt));
      const days = activity.status === "ok" ? activity.data : null;
      return {
        key: section(key, keyData),
        balance: section(credits, (value) => balanceData(value, days, lowLine)),
        activity,
      };
    },

    /** Drops every kept answer, so the next report reads again. */
    forget() {
      kept.clear();
    },
  };
}

export type UsageReader = ReturnType<typeof usageReader>;
