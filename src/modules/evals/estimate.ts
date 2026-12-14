import { asSchema } from "ai";
import { buildCall, seedStore } from "./attempt";
import type { EvalCase, EvalGroup } from "./case";
import type { Price } from "./models";

/** Output tokens allowed for in one call, unless the call's own cap is lower. */
export const OUTPUT_ALLOWANCE = 1000;
const CHARS_PER_TOKEN = 4;

/** Tokens one attempt is expected to use. */
export type CaseSize = { input: number; output: number };

type Call = Awaited<ReturnType<typeof buildCall>>["call"];

/** A rough prompt size in tokens: the instructions, the message and the tool definitions, at four characters a token. */
export async function promptTokens(call: Call): Promise<number> {
  const tools = await Promise.all(
    Object.entries(call.tools ?? {}).map(
      async ([name, tool]) =>
        name + (tool.description ?? "") + JSON.stringify(await asSchema(tool.inputSchema).jsonSchema),
    ),
  );
  const instructions = typeof call.instructions === "string" ? call.instructions : "";
  return Math.ceil([instructions, call.prompt, ...tools].join("").length / CHARS_PER_TOKEN);
}

const sizes = new Map<string, Promise<CaseSize>>();

/** The size of a case's call. Cases are code, so each is measured once. */
export function caseSize(group: EvalGroup, c: EvalCase): Promise<CaseSize> {
  let size = sizes.get(c.id);
  if (!size) {
    size = buildCall(seedStore(c), group, c).then(async ({ call }) => ({
      input: await promptTokens(call),
      output: Math.min(OUTPUT_ALLOWANCE, call.maxOutputTokens ?? OUTPUT_ALLOWANCE),
    }));
    sizes.set(c.id, size);
  }
  return size;
}

/**
 * The estimate (PRD M7): every case's prompt and output allowance at the published
 * price, times the attempts. One call per attempt is assumed, so retries are not
 * in it. Null when the price is unknown.
 */
export function estimateCost(cases: CaseSize[], attempts: number, price: Price | null): number | null {
  if (!price) return null;
  const onePass = cases.reduce((sum, c) => sum + c.input * price.input + c.output * price.output, 0);
  return (attempts * onePass) / 1_000_000;
}
