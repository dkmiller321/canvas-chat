import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { stillResponse } from "@/modules/video/serve";
import { clipId } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** The clip's current still. */
export const GET = video.route(async (_req: Request, { params }: Context) => {
  const id = clipId.safeParse((await params).id);
  return stillResponse(id.success ? await videoApp().store.getClip(id.data) : null);
});
