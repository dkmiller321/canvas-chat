import { videoApp } from "@/modules/video/app";
import { regenerateStill } from "@/modules/video/engine";
import { video } from "@/modules/video/gate";
import { clipId, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** "Try another still" (V5): a new still from the same prompts. */
export const POST = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  if (!id.success) return new Response("Not found", { status: 404 });
  const outcome = await regenerateStill(videoApp(), id.data);
  return outcome.ok ? Response.json({ id: id.data }, { status: 202 }) : refused(outcome.refusal);
});
