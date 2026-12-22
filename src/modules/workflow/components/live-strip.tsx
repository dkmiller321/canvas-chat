"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import type { Live, LiveEvent } from "../types";
import { Ago, clockTime, useInBrowser } from "./time";

/** What one event says: the tool, the file, and the stage and feature it stands for. */
function EventLine({ event }: { event: LiveEvent }) {
  const place = [event.stageName, event.feature && `for ${event.feature.title}`].filter(Boolean).join(", ");
  return (
    <>
      <span className="shrink-0 font-medium">{event.tool}</span>
      {event.path && <code className="min-w-0 truncate font-mono text-[0.92em]">{event.path}</code>}
      {place && <span className="shrink-0 text-muted-foreground">{place}</span>}
    </>
  );
}

/**
 * The live strip (W15): what the tracked repository's agent did last, and whether it is
 * still at it. The page asks the server for it every few seconds while it is visible.
 */
export function LiveStrip({ live }: { live: Live }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const inBrowser = useInBrowser();
  const { last } = live;

  return (
    <section
      data-testid="live-strip"
      data-active={String(live.active)}
      aria-label="What the agent is doing"
      className="rounded-lg border bg-card text-sm"
    >
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <p className="flex shrink-0 items-center gap-2 font-medium">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              live.active
                ? "animate-pulse bg-[oklch(0.55_0.14_152)] motion-reduce:animate-none dark:bg-[oklch(0.76_0.15_152)]"
                : "bg-muted-foreground/40",
            )}
          />
          {!last
            ? "No activity yet"
            : live.active
              ? "Active"
              : inBrowser
                ? `Quiet since ${clockTime(last.at, new Date())}`
                : "Quiet"}
        </p>
        {last ? (
          <>
            <p
              data-testid="live-last"
              data-tool={last.tool}
              data-stage={last.stage ?? ""}
              className="flex min-w-0 flex-1 items-baseline gap-2"
            >
              <EventLine event={last} />
            </p>
            <Ago at={last.at} className="shrink-0 text-xs text-muted-foreground tabular-nums" />
            <button
              type="button"
              data-testid="live-recent-toggle"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              onClick={() => setOpen(!open)}
              className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Latest events
              <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </button>
          </>
        ) : (
          <p className="text-muted-foreground">
            Events come from the hooks of the tracked repository, each time its agent writes a file or runs a command.
          </p>
        )}
      </div>
      {open && last && (
        <ol id={listId} className="border-t px-4 py-2">
          {live.recent.map((event) => (
            <li
              key={event.id}
              data-testid="live-event"
              data-tool={event.tool}
              data-stage={event.stage ?? ""}
              className="flex items-baseline gap-2 py-1"
            >
              <EventLine event={event} />
              <Ago at={event.at} className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums" />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
