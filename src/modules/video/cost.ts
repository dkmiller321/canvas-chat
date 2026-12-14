/** What a call cost, and whether a step fits under the spending cap (PRD V6, V12). Pure. */

export type SpendKind = "text" | "image" | "video";
export type CostSource = "reported" | "estimated";
export type Cost = { usd: number; source: CostSource };

/** The cap counts the spend of the last 24 hours. */
export const SPEND_WINDOW_MS = 24 * 60 * 60 * 1000;

const isAmount = (usd: number | null): usd is number => usd !== null && Number.isFinite(usd) && usd >= 0;

/**
 * The cost of a billed call: what the provider reported; or the list price, marked
 * as an estimate, when it reported nothing; or null when there is no price either.
 */
export function resolveCost(reportedUsd: number | null, listUsd: number | null): Cost | null {
  if (isAmount(reportedUsd)) return { usd: reportedUsd, source: "reported" };
  if (isAmount(listUsd)) return { usd: listUsd, source: "estimated" };
  return null;
}

/** Removes floating-point noise from a sum of dollar amounts. */
export const roundUsd = (usd: number) => Math.round(usd * 1e6) / 1e6;

export const windowStart = (now: Date) => new Date(now.getTime() - SPEND_WINDOW_MS);

/** The spend inside the last 24 hours. A row exactly 24 hours old no longer counts. */
export function spentInWindow(rows: readonly { usd: number; createdAt: Date }[], now: Date): number {
  const from = windowStart(now).getTime();
  return roundUsd(rows.filter((r) => r.createdAt.getTime() > from).reduce((sum, r) => sum + r.usd, 0));
}

/**
 * V12: a step is refused when the spend of the last 24 hours plus the step's estimate
 * would pass the cap. A step with no known price is refused once the cap is reached.
 */
export function fitsUnderCap(spentUsd: number, estimateUsd: number | null, capUsd: number): boolean {
  if (estimateUsd === null) return spentUsd < capUsd;
  return roundUsd(spentUsd + estimateUsd) <= capUsd;
}

/** A clip's cost by step, from its spend rows. */
export function costByKind(rows: readonly { kind: SpendKind; usd: number }[]) {
  const sum = (kind: SpendKind) => roundUsd(rows.filter((r) => r.kind === kind).reduce((s, r) => s + r.usd, 0));
  const text = sum("text");
  const image = sum("image");
  const video = sum("video");
  return { text, image, video, total: roundUsd(text + image + video) };
}

/** Dollars with two decimals, as the page shows them (docs/E2E_TESTS.md §7.3). */
export const formatUsd = (usd: number) => `$${usd.toFixed(2)}`;
