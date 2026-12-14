import { AppShell } from "@/components/app-shell";

/** The app inside its shell: the sidebar and a page. Render-only routes (e.g. /render) sit outside it. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
