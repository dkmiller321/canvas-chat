import { Sidebar, type ModuleLink } from "@/components/sidebar";
import { enabledModules } from "@/modules";

export function AppShell({ children }: { children: React.ReactNode }) {
  // One sidebar entry for each page module that is switched on, in list order (PRD MOD3).
  const moduleLinks = enabledModules().flatMap((m): ModuleLink[] => {
    if (!m.page) return [];
    const Icon = m.page.icon;
    return [{ id: m.id, name: m.name, href: m.page.href, icon: <Icon /> }];
  });
  return (
    <div className="flex h-full">
      <Sidebar moduleLinks={moduleLinks} />
      <main className="flex min-w-0 flex-1">{children}</main>
    </div>
  );
}
