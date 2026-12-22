import { SquareKanban } from "lucide-react";
import type { Module } from "@/modules/types";
import { workflow } from "./gate";

/**
 * Workflow: where each feature of a tracked project stands in the eight-stage build
 * method (PRD Addendum F). It adds nothing to chat and uses no other module.
 */
export const workflowModule: Module = {
  id: workflow.id,
  name: "Workflow",
  routes: ["/workflow", "/api/workflow", "/api/test/workflow"],
  page: { href: "/workflow", icon: SquareKanban },
  // Only this module's four tables are emptied. What is kept of GitHub's answers goes too, and the fake starts over.
  reset: async () => {
    const [{ clearWorkflow }, { facts }, { resetMock }] = await Promise.all([
      import("./store"),
      import("./app"),
      import("./github/mock"),
    ]);
    await clearWorkflow();
    facts().forget();
    resetMock();
  },
};
