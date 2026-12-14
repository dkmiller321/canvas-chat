import { Sidebar, type ModuleLink } from "@/components/sidebar";
import { enabledModules } from "@/modules";

/** The sidebar and the page beside it. Both are built from the module list (PRD MOD3). */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const enabled = enabledModules();
  // One sidebar entry for each page module that is switched on, in list order.
  const moduleLinks = enabled.flatMap((m): ModuleLink[] => {
    if (!m.page) return [];
    const Icon = m.page.icon;
    return [{ id: m.id, name: m.name, href: m.page.href, icon: <Icon /> }];
  });
  // A module with more than a link brings its own section, e.g. Chat's conversation list.
  const sections = await Promise.all(
    enabled.flatMap((m) => (m.sidebar ? [m.sidebar().then((Section) => ({ id: m.id, Section }))] : [])),
  );
  return (
    <div className="flex h-full">
      <Sidebar moduleLinks={moduleLinks}>
        {sections.map(({ id, Section }) => (
          <Section key={id} />
        ))}
      </Sidebar>
      <main className="flex min-w-0 flex-1">{children}</main>
    </div>
  );
}
