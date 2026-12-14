import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { videoResponse } from "@/modules/video/serve";
import { clipId } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** The finished clip as an MP4, in parts when the player asks for a range (V10). */
export const GET = video.route(async (req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  const clip = id.success ? await videoApp().store.getClip(id.data) : null;
  const download = new URL(req.url).searchParams.get("download") === "1";
  return videoResponse(clip, req.headers.get("range"), download);
});
