import { estimateRequest, planRun } from "@/lib/evals/plan";

export const dynamic = "force-dynamic";

/** The calls a run would make and their estimated cost per model (M7). */
export async function POST(req: Request) {
  const parsed = estimateRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const plan = await planRun(parsed.data);
  if ("error" in plan) return Response.json({ error: plan.error }, { status: plan.status });
  return Response.json({ models: plan.estimate });
}
