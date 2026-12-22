import { workflow } from "@/modules/workflow/gate";
import { changeMiss, jsonOf, removeMiss, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Name the pull request that closes a miss, or take it away again. */
export const PATCH = workflow.route(async (req: Request, { params }: Context) =>
  respond(await changeMiss((await params).id, await jsonOf(req))),
);

export const DELETE = workflow.route(async (_req: Request, { params }: Context) =>
  respond(await removeMiss((await params).id)),
);
