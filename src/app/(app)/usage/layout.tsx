import { usage } from "@/modules/usage/gate";

/** Answers 404 while the Usage module is switched off (PRD MOD6). */
export default function UsageLayout({ children }: { children: React.ReactNode }) {
  usage.check();
  return children;
}
