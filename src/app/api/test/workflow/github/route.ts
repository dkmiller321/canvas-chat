import { env } from "@/lib/env";
import { workflow } from "@/modules/workflow/gate";
import { jsonOf, pickGitHubScript, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

/** Test-only: pick the fake GitHub's script, so the next read shows it. 404 unless MOCK_LLM=1. */
export const POST = workflow.route(async (req: Request) => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  return respond(pickGitHubScript(await jsonOf(req)));
});
