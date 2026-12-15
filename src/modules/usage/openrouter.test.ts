import { describe, expect, it } from "vitest";
import { AccountError } from "./account";
import { ANSWER_TIMEOUT_MS, openRouterAccount, type FetchLike } from "./openrouter";

const APP_KEY = "sk-or-v1-app-0123456789abcdef";
const MANAGER_KEY = "sk-or-v1-manager-fedcba9876543210";

type Call = { url: string; method: string | undefined; authorization: string | null };

/** A fetch that answers from a table of paths and records what it was asked. */
function fakeFetch(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, method: init?.method, authorization: new Headers(init?.headers).get("authorization") });
    const answer = answers[new URL(url).pathname];
    if (!answer) throw new Error(`No answer scripted for ${url}`);
    return answer();
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

// The shapes of OpenRouter's API reference, with the fields this module does not use left in.
const KEY_BODY = {
  data: {
    label: "sk-or-v1-abc...xyz",
    limit: null,
    limit_remaining: null,
    limit_reset: null,
    usage: 41.5,
    usage_daily: 0.42,
    usage_weekly: 3.1,
    usage_monthly: 9.87,
    byok_usage: 0,
    include_byok_in_limit: false,
    is_free_tier: false,
    is_management_key: false,
    is_provisioning_key: false,
    budgets: [],
    effective_budget: null,
    free_model_daily_requests: { used: 12, limit: 1000, remaining: 988 },
    expires_at: null,
    rate_limit: -1,
  },
};

const CREDITS_BODY = { data: { total_credits: 50, total_usage: 37.66 } };

const ACTIVITY_BODY = {
  data: [
    {
      date: "2026-12-13",
      model: "openai/gpt-x",
      model_permaslug: "openai/gpt-x-2026-01-01",
      endpoint_id: "e1",
      provider_name: "OpenAI",
      usage: 0.3,
      byok_usage_inference: 0,
      requests: 10,
      prompt_tokens: 10000,
      completion_tokens: 2000,
      reasoning_tokens: 0,
      cached_tokens: 0,
    },
    { date: "2026-12-12 00:00:00", model: "some/video", usage: 0.7, requests: 1 },
    { date: "not a date", model: "some/other", usage: 9 },
  ],
};

function account(answers: Record<string, () => Response | Promise<Response>>, managementKey = MANAGER_KEY) {
  const { fetch, calls } = fakeFetch(answers);
  return { account: openRouterAccount({ appKey: APP_KEY, managementKey, fetch }), calls };
}

describe("the real account's requests (T6)", () => {
  it("sends three GET requests, each with its own key as a bearer token", async () => {
    const { account: real, calls } = account({
      "/api/v1/key": () => json(KEY_BODY),
      "/api/v1/credits": () => json(CREDITS_BODY),
      "/api/v1/activity": () => json(ACTIVITY_BODY),
    });
    await real.key();
    await real.credits();
    await real.activity();
    expect(calls).toEqual([
      { url: "https://openrouter.ai/api/v1/key", method: "GET", authorization: `Bearer ${APP_KEY}` },
      { url: "https://openrouter.ai/api/v1/credits", method: "GET", authorization: `Bearer ${MANAGER_KEY}` },
      { url: "https://openrouter.ai/api/v1/activity", method: "GET", authorization: `Bearer ${MANAGER_KEY}` },
    ]);
  });

  it("has a management key only when one is set", () => {
    expect(account({}).account.hasManagementKey).toBe(true);
    expect(account({}, "").account.hasManagementKey).toBe(false);
  });
});

describe("reading OpenRouter's answers", () => {
  it("reads the key's numbers and ignores the fields it does not know", async () => {
    const { account: real } = account({ "/api/v1/key": () => json(KEY_BODY) });
    expect(await real.key()).toEqual({
      label: "sk-or-v1-abc...xyz",
      usage: 41.5,
      usageDaily: 0.42,
      usageWeekly: 3.1,
      usageMonthly: 9.87,
      limit: null,
      limitRemaining: null,
      limitReset: null,
      freeRequests: { used: 12, limit: 1000 },
      expiresAt: null,
    });
  });

  it("reads a limit and an expiry", async () => {
    const data = {
      ...KEY_BODY.data,
      limit: 20,
      limit_remaining: 10.13,
      limit_reset: "monthly",
      expires_at: "2027-06-30T00:00:00Z",
    };
    const { account: real } = account({ "/api/v1/key": () => json({ data }) });
    expect(await real.key()).toMatchObject({
      limit: 20,
      limitRemaining: 10.13,
      limitReset: "monthly",
      expiresAt: "2027-06-30T00:00:00.000Z",
    });
  });

  it("makes a missing or unreadable optional field null, not zero", async () => {
    const data = { label: "k", usage: 1, free_model_daily_requests: "soon", expires_at: "whenever" };
    const { account: real } = account({ "/api/v1/key": () => json({ data }) });
    expect(await real.key()).toEqual({
      label: "k",
      usage: 1,
      usageDaily: null,
      usageWeekly: null,
      usageMonthly: null,
      limit: null,
      limitRemaining: null,
      limitReset: null,
      freeRequests: null,
      expiresAt: null,
    });
  });

  it("reads the credits", async () => {
    const { account: real } = account({ "/api/v1/credits": () => json(CREDITS_BODY) });
    expect(await real.credits()).toEqual({ bought: 50, used: 37.66 });
  });

  it("reads the activity rows, with a missing count adding nothing and an undated row left out", async () => {
    const { account: real } = account({ "/api/v1/activity": () => json(ACTIVITY_BODY) });
    expect(await real.activity()).toEqual([
      {
        date: "2026-12-13",
        model: "openai/gpt-x",
        usd: 0.3,
        requests: 10,
        promptTokens: 10000,
        completionTokens: 2000,
      },
      { date: "2026-12-12", model: "some/video", usd: 0.7, requests: 1, promptTokens: 0, completionTokens: 0 },
    ]);
  });
});

describe("failures (T6, T7)", () => {
  // An answer that quotes both keys back, as a careless upstream might.
  const echo = (status: number) => () =>
    json({ error: { code: status, message: `bad key ${APP_KEY} or ${MANAGER_KEY}` } }, status);

  async function failure(run: () => Promise<unknown>): Promise<AccountError> {
    const error = await run().then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AccountError);
    return error as AccountError;
  }

  it.each([
    [401, "key_rejected"],
    [403, "no_permission"],
    [429, "rate_limited"],
    [500, "provider_error"],
    [402, "provider_error"],
  ] as const)("turns a %s into %s, for either key, without quoting OpenRouter", async (status, code) => {
    const { account: real } = account({
      "/api/v1/key": echo(status),
      "/api/v1/credits": echo(status),
      "/api/v1/activity": echo(status),
    });
    for (const run of [() => real.key(), () => real.credits(), () => real.activity()]) {
      const error = await failure(run);
      expect(error.code).toBe(code);
      expect(error.message).not.toContain(APP_KEY);
      expect(error.message).not.toContain(MANAGER_KEY);
      expect(error.message).not.toContain("sk-or-");
    }
  });

  it("names the variable to check for each key", async () => {
    const { account: real } = account({ "/api/v1/key": echo(401), "/api/v1/credits": echo(403) });
    expect((await failure(() => real.key())).message).toContain("OPENROUTER_API_KEY");
    expect((await failure(() => real.credits())).message).toContain("OPENROUTER_MANAGER_KEY");
  });

  it("treats a body it cannot read as a provider error", async () => {
    const { account: real } = account({
      "/api/v1/key": () => new Response("<html>gateway</html>", { status: 200 }),
      "/api/v1/credits": () => json({ data: { total_credits: "fifty" } }),
    });
    expect((await failure(() => real.key())).code).toBe("provider_error");
    expect((await failure(() => real.credits())).code).toBe("provider_error");
  });

  it("treats a network error as unreachable, without passing on its text", async () => {
    const fetch: FetchLike = async () => {
      throw new TypeError(`fetch failed for Bearer ${APP_KEY}`);
    };
    const real = openRouterAccount({ appKey: APP_KEY, managementKey: MANAGER_KEY, fetch });
    const error = await failure(() => real.key());
    expect(error.code).toBe("unreachable");
    expect(error.message).not.toContain(APP_KEY);
    expect(error.cause).toBeUndefined();
  });

  it("gives up on a call with no answer in time", async () => {
    expect(ANSWER_TIMEOUT_MS).toBe(10_000);
    // Never answers: it only ends when the call's own time limit aborts it.
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const real = openRouterAccount({ appKey: APP_KEY, managementKey: MANAGER_KEY, fetch, timeoutMs: 20 });
    expect((await failure(() => real.activity())).code).toBe("unreachable");
  });
});
