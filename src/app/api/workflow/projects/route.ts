import { workflow } from "@/modules/workflow/gate";
import { addProject, jsonOf, listProjects, respond } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

/** Every tracked project, oldest first (W2). */
export const GET = workflow.route(async () => respond(await listProjects()));

/** Track a repository. Its key is made from the repository's name unless one is given. */
export const POST = workflow.route(async (req: Request) => respond(await addProject(await jsonOf(req))));
