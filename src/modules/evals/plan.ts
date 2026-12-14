import { z } from "zod";
import { GROUP_IDS, type EvalGroup } from "./case";
import { caseSize, estimateCost } from "./estimate";
import { lookupModel, type ModelInfo } from "./models";
import { groupsFor } from "./suite";

const unique = (values: string[]) => new Set(values).size === values.length;

/** What a run tests. The estimate takes the same fields, without the cap. */
export const runRequest = z.object({
  models: z.array(z.string().trim().min(1)).min(1).max(4).refine(unique, "A model is listed twice"),
  groups: z.array(z.enum(GROUP_IDS)).min(1).refine(unique, "A group is listed twice").optional(),
  attemptsPerCase: z.number().int().min(1).max(10).default(3),
  costCap: z.number().positive().default(2),
});
export const estimateRequest = runRequest.omit({ costCap: true });

export type RunPlan = {
  models: ModelInfo[];
  groups: EvalGroup[];
  attemptsPerCase: number;
  /** Per model: the calls a run makes and their estimated cost in dollars (null: price unknown). */
  estimate: { id: string; calls: number; cost: number | null }[];
};
export type Refusal = { error: string; status: 400 | 503 };

/** Check the models (M6) and work out what a run would do and cost (M7). */
export async function planRun(request: z.infer<typeof estimateRequest>): Promise<RunPlan | Refusal> {
  const models: ModelInfo[] = [];
  for (const id of request.models) {
    const model = await lookupModel(id);
    if (model === "unknown") return { error: `There is no model called ${id}.`, status: 400 };
    if (model === "unavailable") {
      return { error: `OpenRouter's model list could not be loaded, so ${id} cannot be checked.`, status: 503 };
    }
    if (!model.supportsTools) {
      return { error: `${id} does not support tool calling, which the app needs.`, status: 400 };
    }
    models.push(model);
  }
  const groups = groupsFor(request.groups);
  const sizes = await Promise.all(groups.flatMap((g) => g.cases.map((c) => caseSize(g, c))));
  return {
    models,
    groups,
    attemptsPerCase: request.attemptsPerCase,
    estimate: models.map((m) => ({
      id: m.id,
      calls: sizes.length * request.attemptsPerCase,
      cost: estimateCost(sizes, request.attemptsPerCase, m.price),
    })),
  };
}

/** The part of a run's estimate that is known, in dollars. */
export const estimatedTotal = (plan: RunPlan) => plan.estimate.reduce((sum, e) => sum + (e.cost ?? 0), 0);
