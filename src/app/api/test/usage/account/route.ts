import { env } from "@/lib/env";
import { usageApp } from "@/modules/usage/app";
import { usage } from "@/modules/usage/gate";
import { ACCOUNT_SCRIPTS, accountRequest, pickScript } from "@/modules/usage/mock";

export const dynamic = "force-dynamic";

/** Test-only: pick the mock account's script, so the next read shows it. 404 unless MOCK_LLM=1. */
export const POST = usage.route(async (req: Request) => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  const body = accountRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: `script must be one of: ${ACCOUNT_SCRIPTS.join(", ")}` }, { status: 400 });
  }
  pickScript(body.data.script);
  usageApp().forget();
  return Response.json({ ok: true });
});
