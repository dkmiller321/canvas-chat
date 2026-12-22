import { workflow } from "@/modules/workflow/gate";

/** Answers 404 while the Workflow module is switched off (PRD MOD6, W1). */
export default function WorkflowLayout({ children }: { children: React.ReactNode }) {
  workflow.check();
  return children;
}
