import { videoApp } from "@/modules/video/app";
import { createClip } from "@/modules/video/engine";
import { video } from "@/modules/video/gate";
import { readClipRequest } from "@/modules/video/request";
import { clipSummary, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

/** The library: every clip, newest first (V11). */
export const GET = video.route(async () => {
  const clips = await videoApp().store.listClips();
  return Response.json(clips.map(clipSummary));
});

/** A new clip from an idea, sent as JSON, or as a form when it comes with a picture (V2, V17). It starts with its prompts and its still; no video is made until Animate. */
export const POST = video.route(async (req: Request) => {
  const body = await readClipRequest(req);
  if (!body.ok) return Response.json({ error: body.error }, { status: 400 });
  const outcome = await createClip(videoApp(), body.input);
  return outcome.ok ? Response.json(outcome.value, { status: 201 }) : refused(outcome.refusal);
});
