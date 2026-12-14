import { env } from "@/lib/env";
import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { restartWorker } from "@/modules/video/testing";

export const dynamic = "force-dynamic";

/** Test-only: restart the video worker, as a server restart would. 404 unless MOCK_LLM=1. */
export const POST = video.route(async () => {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  await restartWorker(videoApp());
  return Response.json({ ok: true });
});
