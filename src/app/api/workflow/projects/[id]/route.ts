import { workflow } from "@/modules/workflow/gate";
import { changeProject, jsonOf, removeProject, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Change a project's name, repository or files (W21). */
export const PATCH = workflow.route(async (req: Request, { params }: Context) =>
  respond(await changeProject((await params).id, await jsonOf(req))),
);

/** Stop tracking a repository. Its features, events and misses go with it. */
export const DELETE = workflow.route(async (_req: Request, { params }: Context) =>
  respond(await removeProject((await params).id)),
);
