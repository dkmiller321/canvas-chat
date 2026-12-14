import { env } from "@/lib/env";
import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { addTestSpend, spendRequest } from "@/modules/video/testing";

export const dynamic = "force-dynamic";

/** Test-only: add one spend row, so a spec can reach the cap without making clips. 404 unless MOCK_LLM=1. */
export const POST = video.route(async (req: Request) => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  const body = spendRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "usd must be a positive number" }, { status: 400 });
  await addTestSpend(videoApp(), body.data);
  return Response.json({ ok: true });
});
