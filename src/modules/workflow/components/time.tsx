"use client";

import { useSyncExternalStore } from "react";
import { ago } from "../format";

const never = () => () => {};

/** False on the server and while the browser takes the page over, so both write the same text. */
export const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const UTC = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});
const CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** The reader's own time of day, or the date when it was not today. */
export function clockTime(iso: string, now: Date): string {
  const then = new Date(iso);
  return then.toDateString() === now.toDateString() ? CLOCK.format(then) : DAY.format(then);
}

/**
 * How long ago something happened, in the reader's words once the browser has the page:
 * "2 minutes ago". Before that it is the moment itself, in UTC, so the server and the
 * browser write the same text.
 */
export function Ago({ at, ...rest }: { at: string } & React.ComponentProps<"time">) {
  const inBrowser = useInBrowser();
  return (
    <time dateTime={at} title={UTC.format(new Date(at))} {...rest}>
      {inBrowser ? ago(new Date(at), new Date()) : UTC.format(new Date(at))}
    </time>
  );
}
