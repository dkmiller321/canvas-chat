import { env, type Env } from "@/lib/env";
import type { Account } from "./account";
import { mockAccount } from "./mock";
import { openRouterAccount, type FetchLike } from "./openrouter";
import { usageReader, type UsageReader } from "./reader";

type Keys = Pick<Env, "mockLlm" | "openRouterApiKey" | "openRouterManagerKey">;

/**
 * The account behind the page. With MOCK_LLM=1 it is the scripted fake, asked for anew on
 * every report so a test's script takes effect; the real account is then never made.
 */
export function accountFor(keys: Keys, fetch?: FetchLike): () => Account {
  if (keys.mockLlm) return () => mockAccount();
  const real = openRouterAccount({ appKey: keys.openRouterApiKey, managementKey: keys.openRouterManagerKey, fetch });
  return () => real;
}

// On globalThis because Next bundles each route separately: the page and the API share one set of kept answers.
const holder = globalThis as typeof globalThis & { __usageReader?: UsageReader };

/** The one reader of the running server. */
export function usageApp(): UsageReader {
  if (!holder.__usageReader) {
    const e = env();
    holder.__usageReader = usageReader({ account: accountFor(e), lowLine: e.lowBalanceUsd });
  }
  return holder.__usageReader;
}
