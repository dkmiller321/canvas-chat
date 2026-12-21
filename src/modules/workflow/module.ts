import type { Module } from "@/modules/types";
import { workflow } from "./gate";

/**
 * Workflow: where each feature of a tracked project stands in the eight-stage build
 * method (PRD Addendum F). It adds nothing to chat and uses no other module.
 */
export const workflowModule: Module = {
  id: workflow.id,
  name: "Workflow",
  routes: ["/api/workflow"],
  // Only this module's four tables are emptied.
  reset: async () => {
    const { clearWorkflow } = await import("./store");
    await clearWorkflow();
  },
};
