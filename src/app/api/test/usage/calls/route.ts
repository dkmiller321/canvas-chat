import { env } from "@/lib/env";
import { usage } from "@/modules/usage/gate";
import { mockCalls } from "@/modules/usage/mock";

export const dynamic = "force-dynamic";

/** Test-only: how many calls the mock account has received for each endpoint. 404 unless MOCK_LLM=1. */
export const GET = usage.route(async () => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  return Response.json(mockCalls());
});
