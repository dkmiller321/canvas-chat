import { z } from "zod";
import { accountError, type Account, type ActivityRow, type KeyAnswer, type KeyRole } from "./account";

/**
 * The real account: three GET requests to OpenRouter and nothing else (PRD T6). A key
 * goes into the Authorization header here and nowhere else. Shapes are from OpenRouter's
 * API reference, read on Dec 14, 2026.
 */

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
/** A call with no answer by then counts as unreachable. */
export const ANSWER_TIMEOUT_MS = 10_000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** An amount OpenRouter may leave out. */
const amount = z.number().nullish().catch(null);

const keyBody = z.object({
  data: z.object({
    label: z.string(),
    usage: z.number(),
    usage_daily: amount,
    usage_weekly: amount,
    usage_monthly: amount,
    limit: amount,
    limit_remaining: amount,
    limit_reset: z.string().nullish().catch(null),
    free_model_daily_requests: z.object({ used: z.number(), limit: z.number() }).nullish().catch(null),
    expires_at: z.string().nullish().catch(null),
  }),
});

const creditsBody = z.object({ data: z.object({ total_credits: z.number(), total_usage: z.number() }) });

/** A count a row may leave out, as a video model's row leaves out tokens. It then adds nothing to a sum. */
const count = z.number().nullish().catch(null);

const activityBody = z.object({
  data: z.array(
    z.object({
      date: z.string(),
      model: z.string(),
      usage: z.number(),
      requests: count,
      prompt_tokens: count,
      completion_tokens: count,
    }),
  ),
});

const DAY = /^\d{4}-\d{2}-\d{2}/;

/** An ISO time, or null for a missing or unreadable one. */
function isoTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

export type OpenRouterAccountConfig = {
  appKey: string;
  /** Empty when the owner has set none. */
  managementKey: string;
  /** Injected in unit tests. */
  fetch?: FetchLike;
  timeoutMs?: number;
};

export function openRouterAccount(config: OpenRouterAccountConfig): Account {
  const { appKey, managementKey, timeoutMs = ANSWER_TIMEOUT_MS } = config;
  const send: FetchLike = config.fetch ?? ((input, init) => fetch(input, init));

  async function get<T>(path: string, key: string, role: KeyRole, body: z.ZodType<T>): Promise<T> {
    let res: Response;
    try {
      res = await send(`${OPENROUTER_BASE_URL}${path}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${key}` },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      // No answer: the network failed or the time ran out. The cause is dropped, since it can quote the request.
      throw accountError("unreachable", role);
    }
    if (res.status === 401) throw accountError("key_rejected", role);
    if (res.status === 403) throw accountError("no_permission", role);
    if (res.status === 429) throw accountError("rate_limited", role);
    if (!res.ok) throw accountError("provider_error", role, res.status);
    const parsed = body.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw accountError("provider_error", role);
    return parsed.data;
  }

  return {
    hasManagementKey: managementKey !== "",

    async key(): Promise<KeyAnswer> {
      const { data } = await get("/key", appKey, "app", keyBody);
      return {
        label: data.label,
        usage: data.usage,
        usageDaily: data.usage_daily ?? null,
        usageWeekly: data.usage_weekly ?? null,
        usageMonthly: data.usage_monthly ?? null,
        limit: data.limit ?? null,
        limitRemaining: data.limit_remaining ?? null,
        limitReset: data.limit_reset ?? null,
        freeRequests: data.free_model_daily_requests
          ? { used: data.free_model_daily_requests.used, limit: data.free_model_daily_requests.limit }
          : null,
        expiresAt: isoTime(data.expires_at),
      };
    },

    async credits() {
      const { data } = await get("/credits", managementKey, "management", creditsBody);
      return { bought: data.total_credits, used: data.total_usage };
    },

    async activity(): Promise<ActivityRow[]> {
      const { data } = await get("/activity", managementKey, "management", activityBody);
      return data.flatMap((row) =>
        // A row whose date cannot be read belongs to no day.
        DAY.test(row.date)
          ? [
              {
                date: row.date.slice(0, 10),
                model: row.model,
                usd: row.usage,
                requests: row.requests ?? 0,
                promptTokens: row.prompt_tokens ?? 0,
                completionTokens: row.completion_tokens ?? 0,
              },
            ]
          : [],
      );
    },
  };
}
