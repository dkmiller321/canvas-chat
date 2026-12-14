import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { chooseModel, videoModels } from "@/modules/video/models";
import { modelRequest, refused } from "@/modules/video/view";

export const dynamic = "force-dynamic";

/** The image model and the video model in use, with the provider's list for each (V16). */
export const GET = video.route(async () => Response.json(await videoModels(videoApp())));

/** Switches the model of one role, or with a null model goes back to its default. */
export const POST = video.route(async (req: Request) => {
  const body = modelRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "The request is not valid." }, { status: 400 });
  }
  const outcome = await chooseModel(videoApp(), body.data.role, body.data.model);
  return outcome.ok ? Response.json(outcome.value) : refused(outcome.refusal);
});
