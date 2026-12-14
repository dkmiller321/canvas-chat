import { videoApp } from "@/modules/video/app";
import { animateClip } from "@/modules/video/engine";
import { video } from "@/modules/video/gate";
import { clipId, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Animate (V7): approves the still. This is the only way a video job is started. */
export const POST = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  if (!id.success) return new Response("Not found", { status: 404 });
  const outcome = await animateClip(videoApp(), id.data);
  return outcome.ok ? Response.json({ id: id.data }, { status: 202 }) : refused(outcome.refusal);
});
