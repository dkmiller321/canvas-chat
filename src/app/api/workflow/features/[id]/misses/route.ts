import { workflow } from "@/modules/workflow/gate";
import { addMiss, jsonOf, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Log a miss against the stage that should have caught it (W16). */
export const POST = workflow.route(async (req: Request, { params }: Context) =>
  respond(await addMiss((await params).id, await jsonOf(req))),
);
