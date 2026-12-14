import { Settings } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

/** A page module's sidebar entry, as the server renders it from the module list. */
export type ModuleLink = { id: string; name: string; href: string; icon: React.ReactNode };

/**
 * The app's sidebar. Its children are the sections modules add at the top (PRD MOD3);
 * below them come one link for each page module, then Settings and the theme switch.
 */
export function Sidebar({ moduleLinks, children }: { moduleLinks: ModuleLink[]; children: React.ReactNode }) {
  return (
    <aside aria-label="Sidebar" className="flex w-64 shrink-0 flex-col border-r bg-sidebar">
      {children}

      <div className="mt-auto flex flex-col gap-1 border-t p-2">
        {moduleLinks.map((m) => (
          <Button key={m.id} asChild variant="ghost" size="sm" className="justify-start">
            <Link href={m.href} data-testid={`${m.id}-link`} data-module-id={m.id}>
              {m.icon} {m.name}
            </Link>
          </Button>
        ))}
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="sm" className="flex-1 justify-start">
            <Link href="/settings" data-testid="settings-link">
              <Settings /> Settings
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
