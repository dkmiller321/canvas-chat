import { FlaskConical } from "lucide-react";
import type { Module } from "@/modules/types";
import { evals } from "./gate";

/**
 * Evals: the built-in suite, runs and results, and the /evals page (PRD Addendum C).
 * The hooks load their code when they run: a run goes through the chat calls, which
 * read the module list, so importing them here would be a circle.
 */
export const evalsModule: Module = {
  id: evals.id,
  name: "Evals",
  routes: ["/evals", "/api/evals"],
  // A case runs the live feature's own code (PRD M2).
  uses: ["chat", "diagrams"],
  page: { href: "/evals", icon: FlaskConical },
  // An eval run lives in the server process, so one still marked as running was cut off.
  startup: async () => {
    const [{ db }, { interruptRunning }] = await Promise.all([import("@/db/client"), import("./runs")]);
    await interruptRunning(db);
  },
  // Stop a run first, so none of its results land after the tables are emptied.
  reset: async () => {
    const [{ cancelRun }, { clearRuns }] = await Promise.all([import("./run-manager"), import("./runs")]);
    await cancelRun();
    await clearRuns();
  },
};
