/**
 * How the Usage page writes its numbers (docs/E2E_TESTS.md §8.3). The locale and, for
 * dates, the time zone are fixed, so the server and the browser write the same text.
 */

/**
 * Dollars: two decimals from $1, three below it, and a minus sign first. Exactly nothing
 * is $0.00, and an amount too small for three decimals is not written as nothing.
 */
export function formatUsd(usd: number): string {
  const size = Math.round(Math.abs(usd) * 1000) / 1000;
  if (size === 0) return usd === 0 ? "$0.00" : "<$0.001";
  const digits = size >= 1 ? 2 : 3;
  const text = size.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${usd < 0 ? "-" : ""}$${text}`;
}

/** A count with thousands separators: 70,000. */
export const formatCount = (count: number) => count.toLocaleString("en-US");

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const UTC_TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const LOCAL_TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** A UTC day (YYYY-MM-DD) as "Dec 13". */
export const formatDay = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

/** A time as the UTC date it falls on: "Jun 30, 2027". */
export const formatDate = (iso: string) => DATE.format(new Date(iso));

/** The time of day: the reader's own in the browser, and UTC, marked as such, where their zone is not known. */
export const formatTime = (iso: string, zone: "local" | "utc") =>
  zone === "local" ? LOCAL_TIME.format(new Date(iso)) : `${UTC_TIME.format(new Date(iso))} UTC`;

/** How long the balance lasts, in words. */
export function formatRunway(days: number): string {
  if (days < 1) return "less than a day";
  return days === 1 ? "about 1 day" : `about ${formatCount(days)} days`;
}
