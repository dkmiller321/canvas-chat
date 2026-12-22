import { workflow } from "@/modules/workflow/gate";
import { notAllowed, respond, takeEvent } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

/** The ingest endpoint: one event from a tracked repository's hook (W4). */
export const POST = workflow.route(async (req: Request) => respond(await takeEvent(req)));

// The log is append-only (W5): nothing here reads, changes or removes an event.
const appendOnly = workflow.route(() => notAllowed("POST"));
// OPTIONS is named too: left out, Next answers it itself, off switch or not, and lists these methods as allowed.
export { appendOnly as DELETE, appendOnly as GET, appendOnly as OPTIONS, appendOnly as PATCH, appendOnly as PUT };
