import { WorkflowView } from "@/modules/workflow/components/workflow-view";
import { openPage } from "@/modules/workflow/service";

export const dynamic = "force-dynamic";

/**
 * Reads the board on the server, so the token and the calls to GitHub never reach the
 * browser (W10). `?project=<key>` picks the project; without it the first one is shown.
 */
export default async function WorkflowPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const { project } = await searchParams;
  const { projects, board } = await openPage(typeof project === "string" ? project : undefined);
  return <WorkflowView projects={projects} initial={board} />;
}
