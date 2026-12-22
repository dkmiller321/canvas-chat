import { env } from "@/lib/env";
import { workflow } from "@/modules/workflow/gate";
import { callsMade } from "@/modules/workflow/github/mock";

export const dynamic = "force-dynamic";

/** Test-only: how many calls the fake GitHub has received since the last reset. 404 unless MOCK_LLM=1. */
export const GET = workflow.route(async () => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  return Response.json(callsMade());
});
