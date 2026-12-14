import { videoApp } from "@/modules/video/app";
import { video } from "@/modules/video/gate";
import { videoStatus } from "@/modules/video/models";

export const dynamic = "force-dynamic";

/** Whether clips can be made, the models in use, the estimates and the spend (V6, V12, V14). */
export const GET = video.route(async () => Response.json(await videoStatus(videoApp())));
