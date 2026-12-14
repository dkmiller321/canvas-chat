import { z } from "zod";
import { evals } from "@/modules/evals/gate";
import { getResults } from "@/modules/evals/runs";

export const dynamic = "force-dynamic";

/** Every attempt of a run, with what the model sent (M11). */
export const GET = evals.route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z
    .string()
    .uuid()
    .safeParse((await params).id);
  const results = id.success ? await getResults(id.data) : null;
  return results ? Response.json(results) : new Response("Not found", { status: 404 });
});
