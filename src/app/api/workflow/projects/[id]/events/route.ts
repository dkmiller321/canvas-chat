import { workflow } from "@/modules/workflow/gate";
import { listEvents, notAllowed, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** A project's events, newest first, each with the feature and the stage it stands for. */
export const GET = workflow.route(async (req: Request, { params }: Context) =>
  respond(await listEvents((await params).id, new URL(req.url).searchParams.get("limit"))),
);

// The log is append-only (W5): nothing here changes or removes an event.
const readOnly = workflow.route(() => notAllowed("GET"));
export { readOnly as DELETE, readOnly as OPTIONS, readOnly as PATCH, readOnly as POST, readOnly as PUT };
