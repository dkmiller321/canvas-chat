import { z } from "zod";
import { evals } from "@/modules/evals/gate";
import { deleteRun, getRun } from "@/modules/evals/runs";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const runId = async ({ params }: Context) =>
  z
    .string()
    .uuid()
    .safeParse((await params).id);

/** A run's settings, progress and summary per model and group (M10). */
export const GET = evals.route(async (_req: Request, context: Context) => {
  const id = await runId(context);
  const run = id.success ? await getRun(id.data) : null;
  return run ? Response.json(run) : new Response("Not found", { status: 404 });
});

/** Delete a finished run (M14). */
export const DELETE = evals.route(async (_req: Request, context: Context) => {
  const id = await runId(context);
  const result = id.success ? await deleteRun(id.data) : "missing";
  if (result === "missing") return new Response("Not found", { status: 404 });
  if (result === "active") return Response.json({ error: "Cancel the run before deleting it." }, { status: 409 });
  return new Response(null, { status: 204 });
});
