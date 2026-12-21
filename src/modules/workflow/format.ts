/** Words for the sentences under each stage. */

/** `3 commits`, `1 commit`. */
export const count = (n: number, noun: string, plural = `${noun}s`) => `${n} ${n === 1 ? noun : plural}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long before `now` something happened, in whole units: `2 days ago`. */
export function ago(then: Date, now: Date): string {
  const ms = Math.max(0, now.getTime() - then.getTime());
  if (ms < MINUTE) return "just now";
  if (ms < HOUR) return `${count(Math.floor(ms / MINUTE), "minute")} ago`;
  if (ms < DAY) return `${count(Math.floor(ms / HOUR), "hour")} ago`;
  return `${count(Math.floor(ms / DAY), "day")} ago`;
}

/** Whole days between two moments. */
export const daysBetween = (then: Date, now: Date) => (now.getTime() - then.getTime()) / DAY;

/** A list in words: `a`, `a and b`, `a, b and c`. */
export function listed(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
