import { evals } from "@/modules/evals/gate";

/** Answers 404 while the Evals module is switched off (PRD MOD6). */
export default function EvalsLayout({ children }: { children: React.ReactNode }) {
  evals.check();
  return children;
}
