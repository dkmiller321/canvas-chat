import { videoApp } from "@/modules/video/app";
import { createClip } from "@/modules/video/engine";
import { video } from "@/modules/video/gate";
import { clipRequest, clipSummary, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

/** The library: every clip, newest first (V11). */
export const GET = video.route(async () => {
  const clips = await videoApp().store.listClips();
  return Response.json(clips.map(clipSummary));
});

/** A new clip from an idea (V2). It starts with its prompts and its still; no video is made until Animate. */
export const POST = video.route(async (req: Request) => {
  const body = clipRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "The request is not valid." }, { status: 400 });
  }
  const outcome = await createClip(videoApp(), body.data);
  return outcome.ok ? Response.json(outcome.value, { status: 201 }) : refused(outcome.refusal);
});
