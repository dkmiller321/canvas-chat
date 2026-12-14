import { z } from "zod";
import { cancelRun } from "@/lib/evals/run-manager";
import { getRun } from "@/lib/evals/runs";

export const dynamic = "force-dynamic";

/** Cancel a run (M9). Answers once the run has stopped; a run that had already ended is left as it is. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z
    .string()
    .uuid()
    .safeParse((await params).id);
  if (!id.success) return new Response("Not found", { status: 404 });
  await cancelRun(id.data);
  const run = await getRun(id.data);
  return run ? Response.json({ status: run.status }) : new Response("Not found", { status: 404 });
}
