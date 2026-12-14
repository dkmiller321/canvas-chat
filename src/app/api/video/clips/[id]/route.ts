import { videoApp } from "@/modules/video/app";
import { deleteClip } from "@/modules/video/engine";
import { video } from "@/modules/video/gate";
import { clipDetail, clipId, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** A clip with its prompts, its attempts and what each step cost (V10, V15). */
export const GET = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  const clip = id.success ? await clipDetail(videoApp(), id.data) : null;
  return clip ? Response.json(clip) : new Response("Not found", { status: 404 });
});

/** Delete a clip and its files (V11). Refused while a step is running. */
export const DELETE = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  if (!id.success) return new Response("Not found", { status: 404 });
  const outcome = await deleteClip(videoApp(), id.data);
  return outcome.ok ? new Response(null, { status: 204 }) : refused(outcome.refusal);
});
