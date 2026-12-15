/** The dollar axis of the 30-day chart. */

const tidy = (usd: number) => Math.round(usd * 1e6) / 1e6;

/**
 * Round amounts from 0 to the first one at or above `max`, two or three steps apart:
 * 1, 2, 2.5 or 5 times a power of ten. `max` is above zero.
 */
export function axisTicks(max: number): number[] {
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const lead = rough / power;
  const step = (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 2.5 ? 2.5 : lead <= 5 ? 5 : 10) * power;
  const steps = Math.ceil(max / step - 1e-9);
  return Array.from({ length: steps + 1 }, (_, i) => tidy(i * step));
}

/** A tick's label, with the decimals its axis needs and no more: $5, $0.50, $0.002. */
export function tickLabel(usd: number, ticks: number[]): string {
  const step = ticks[1] ?? 1;
  const digits = Number.isInteger(step) ? 0 : step >= 0.01 ? 2 : step >= 0.001 ? 3 : 4;
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
