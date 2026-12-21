import { workflow } from "@/modules/workflow/gate";
import { addFeature, jsonOf, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Add a feature to a project. Everything but its key has a default (W3). */
export const POST = workflow.route(async (req: Request, { params }: Context) =>
  respond(await addFeature((await params).id, await jsonOf(req))),
);
