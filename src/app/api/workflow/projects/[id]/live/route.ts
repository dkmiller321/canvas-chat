import { workflow } from "@/modules/workflow/gate";
import { live, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** The board from whatever is kept of GitHub's facts. The strip asks this every few seconds, and it never calls GitHub. */
export const GET = workflow.route(async (_req: Request, { params }: Context) => respond(await live((await params).id)));
