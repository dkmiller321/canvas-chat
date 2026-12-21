import { workflow } from "@/modules/workflow/gate";
import { board, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** The board of a project: each feature with its eight stages, the strip and the loop metrics. */
export const GET = workflow.route(async (_req: Request, { params }: Context) =>
  respond(await board((await params).id)),
);
