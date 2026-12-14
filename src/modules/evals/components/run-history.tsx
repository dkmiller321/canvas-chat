"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RunListItem } from "@/modules/evals/runs";
import { cn } from "@/lib/utils";
import { formatRunDate } from "./run-view";

type Props = {
  runs: RunListItem[];
  shownId: string | undefined;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
};

/** Past runs, newest first (M14). Each opens on its own: runs are never merged into one table. */
export function RunHistory({ runs, shownId, onOpen, onDelete }: Props) {
  return (
    <section aria-labelledby="eval-history-heading" className="flex flex-col gap-2">
      <h2 id="eval-history-heading" className="text-base font-semibold">
        Past runs
      </h2>
      <ul className="flex flex-col overflow-hidden rounded-md border">
        {runs.map((r) => (
          <li
            key={r.id}
            data-testid="eval-history-item"
            data-run-id={r.id}
            className={cn("flex items-center gap-1 border-b pr-1 last:border-b-0", r.id === shownId && "bg-accent")}
          >
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              aria-current={r.id === shownId ? "true" : undefined}
              className="flex min-w-0 flex-1 items-baseline gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="shrink-0">{formatRunDate(r.createdAt)}</span>
              <span className="truncate font-mono text-xs">{r.models.join(", ")}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {r.status} · suite v{r.suiteVersion}
              </span>
            </button>
            {r.status !== "running" && (
              <Button
                data-testid="eval-history-delete"
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete the run of ${formatRunDate(r.createdAt)}`}
                onClick={() => onDelete(r.id)}
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
