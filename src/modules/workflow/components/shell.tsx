import type { ReactNode } from "react";

/**
 * The frame of the Workflow page: its one heading, with room for the page's controls
 * beside it. It is `relative` so that hidden captions are placed inside it and the
 * document does not scroll as a whole, and `min-w-0` so the board scrolls sideways
 * inside it on a narrow window.
 */
export function WorkflowShell({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative min-w-0 flex-1 overflow-y-auto px-8 py-8">
      <div className="flex flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="mb-1 text-xl font-semibold">Workflow</h1>
            <p className="max-w-prose text-sm text-muted-foreground">
              Where each feature stands in the eight-stage method. A stage is verified only when GitHub shows it. What
              the agent says it did is shown as a report.
            </p>
          </div>
          {action}
        </header>
        {children}
      </div>
    </div>
  );
}

/** Shown while the board is on its way. */
export function WorkflowLoading() {
  return (
    <WorkflowShell>
      <p role="status" className="text-sm text-muted-foreground">
        Reading the board&hellip;
      </p>
    </WorkflowShell>
  );
}
