import { workflow } from "@/modules/workflow/gate";
import { refresh, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Reads GitHub's facts again, whatever is kept, and returns the board. */
export const POST = workflow.route(async (_req: Request, { params }: Context) =>
  respond(await refresh((await params).id)),
);
