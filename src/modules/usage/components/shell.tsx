import type { ReactNode } from "react";

/**
 * The frame of the Usage page: its one heading, with room for Refresh beside it.
 * It is `relative` so that the tables' hidden captions are placed inside it. Without that
 * they are placed against the document, which then scrolls as a whole, sidebar included.
 */
export function UsageShell({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative flex-1 overflow-y-auto px-8 py-8">
      <div className="flex max-w-4xl flex-col gap-8">
        <header className="flex items-start justify-between gap-6">
          <div>
            <h1 className="mb-1 text-xl font-semibold">Usage</h1>
            <p className="max-w-prose text-sm text-muted-foreground">
              What OpenRouter reports about your account and the key this app uses. The numbers are read when you open
              the page and kept for a minute; Refresh reads them again.
            </p>
          </div>
          {action}
        </header>
        {children}
      </div>
    </div>
  );
}

/** Shown while the first read is on its way. */
export function UsageLoading() {
  return (
    <UsageShell>
      <p role="status" className="text-sm text-muted-foreground">
        Reading from OpenRouter&hellip;
      </p>
    </UsageShell>
  );
}
