import { workflow } from "@/modules/workflow/gate";
import { changeFeature, jsonOf, removeFeature, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Change any part of a feature but its key (W3). */
export const PATCH = workflow.route(async (req: Request, { params }: Context) =>
  respond(await changeFeature((await params).id, await jsonOf(req))),
);

/** Remove a feature and its misses. Its events stay in the log. */
export const DELETE = workflow.route(async (_req: Request, { params }: Context) =>
  respond(await removeFeature((await params).id)),
);
