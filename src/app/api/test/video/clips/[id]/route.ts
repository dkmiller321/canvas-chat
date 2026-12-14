import { env } from "@/lib/env";
import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { inspectClip } from "@/modules/video/testing";
import { clipId } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Test-only: a clip's job count, spend rows and files. Answers for a deleted clip too. 404 unless MOCK_LLM=1. */
export const GET = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  if (!env().mockLlm || !id.success) return new Response("Not found", { status: 404 });
  return Response.json(await inspectClip(videoApp(), id.data));
});
