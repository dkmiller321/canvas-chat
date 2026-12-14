import { evals } from "@/modules/evals/gate";
import { estimatedTotal, planRun, runRequest } from "@/modules/evals/plan";
import { startRun } from "@/modules/evals/run-manager";
import { listRuns } from "@/modules/evals/runs";

export const dynamic = "force-dynamic";

export const GET = evals.route(async () => Response.json(await listRuns()));

/** Start a run (M5, M6, M8, M9). It keeps going after this response, in the server process. */
export const POST = evals.route(async (req: Request) => {
  const parsed = runRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const plan = await planRun(parsed.data);
  if ("error" in plan) return Response.json({ error: plan.error }, { status: plan.status });

  const { costCap } = parsed.data;
  const estimate = estimatedTotal(plan);
  if (estimate > costCap) {
    const error = `The estimate ($${estimate.toFixed(2)}) is above the spending cap ($${costCap.toFixed(2)}).`;
    return Response.json({ error }, { status: 400 });
  }
  const id = await startRun(plan, costCap);
  if (!id) return Response.json({ error: "Another run is active." }, { status: 409 });
  return Response.json({ id }, { status: 201 });
});
