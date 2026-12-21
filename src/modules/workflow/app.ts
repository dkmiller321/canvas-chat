import { env } from "@/lib/env";
import { sourceFor } from "./github/source";
import { factsKeeper, type FactsKeeper } from "./keep";

// On globalThis because Next bundles each route separately: every route of the module shares one keep.
const holder = globalThis as typeof globalThis & { __workflowFacts?: FactsKeeper };

/** What the server keeps of GitHub's facts, for every project. Empty after a restart. */
export function facts(): FactsKeeper {
  return (holder.__workflowFacts ??= factsKeeper({ source: () => sourceFor(env()) }));
}
