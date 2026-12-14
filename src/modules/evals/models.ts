import { z } from "zod";
import { env } from "@/lib/env";
import { MOCK_EVAL_MODELS, MOCK_EVAL_PRICE } from "@/modules/evals/mock-model";

/** Dollars per million tokens. */
export type Price = { input: number; output: number };
export type ModelInfo = { id: string; allowed: boolean; supportsTools: boolean; price: Price | null };
type Listed = Pick<ModelInfo, "supportsTools" | "price">;

const LIST_URL = "https://openrouter.ai/api/v1/models";
const CACHE_MS = 60 * 60 * 1000;

const list = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      pricing: z.object({ prompt: z.string(), completion: z.string() }).partial().nullish(),
      supported_parameters: z.array(z.string()).nullish(),
    }),
  ),
});

/** OpenRouter quotes dollars per token; a negative price means "varies" (routers). */
export function priceOf(pricing: { prompt?: string; completion?: string } | null | undefined): Price | null {
  const input = Number(pricing?.prompt ?? NaN) * 1_000_000;
  const output = Number(pricing?.completion ?? NaN) * 1_000_000;
  return input >= 0 && output >= 0 ? { input, output } : null;
}

let cache: { at: number; models: Map<string, Listed> } | undefined;

/**
 * OpenRouter's public model list. The request carries no key and nothing about
 * the user. Null when the list cannot be loaded: allowed models can still be
 * tested then, with an unknown price (PRD Addendum C, risks).
 */
async function openRouterModels(): Promise<Map<string, Listed> | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.models;
  const body: unknown = await fetch(LIST_URL, { signal: AbortSignal.timeout(10_000) })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  const parsed = list.safeParse(body);
  if (!parsed.success) return null;
  const models = new Map(
    parsed.data.data.map((m) => [
      m.id,
      { supportsTools: m.supported_parameters?.includes("tools") ?? false, price: priceOf(m.pricing) },
    ]),
  );
  cache = { at: Date.now(), models };
  return models;
}

/**
 * What is known about a model id. "unknown": no such model. "unavailable": the
 * list could not be loaded, so an id outside ALLOWED_MODELS cannot be checked.
 */
export async function lookupModel(id: string): Promise<ModelInfo | "unknown" | "unavailable"> {
  const allowed = env().allowedModels.includes(id);
  // An allowed model is one the app already uses, so it can be tested even when it is not listed.
  const trusted = allowed ? { id, allowed, supportsTools: true, price: null } : null;
  if (env().mockLlm) {
    const mock = MOCK_EVAL_MODELS[id];
    return mock ? { id, allowed, supportsTools: mock.supportsTools, price: MOCK_EVAL_PRICE } : (trusted ?? "unknown");
  }
  const models = await openRouterModels();
  const listed = models?.get(id);
  if (listed) return { id, allowed, ...listed };
  return trusted ?? (models ? "unknown" : "unavailable");
}
