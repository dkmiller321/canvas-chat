"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import type { Metrics } from "../types";

/*
 * The misses each stage should have caught, drawn as plain SVG (W17): one bar for each
 * of the eight stages, in the method's order, so the chart lines up with the board's
 * columns above it. Widths are percentages and heights are pixels, as in the Usage
 * page's chart. Every bar carries its number, and the same numbers are in the table
 * under the chart.
 */

/** The height of the tallest bar. */
const PLOT = 88;
/** Room above the plot for the number on the tallest bar. */
const HEAD = 22;
const HEIGHT = HEAD + PLOT;
const BAR = 24;
const ROUND = 4;
/** A stage with a miss is at least this tall, so it can be seen. */
const MIN_BAR = 3;
const SLOT = 100 / 8;

/** One hue for the one series, the same as the Usage page's bars: validated against the light and the dark surface. */
const BAR_FILL = "fill-[oklch(0.45_0.16_265)] dark:fill-[oklch(0.66_0.14_265)]";

const KEYS: Record<string, (from: number, last: number) => number> = {
  ArrowLeft: (from) => from - 1,
  ArrowRight: (from) => from + 1,
  Home: () => 0,
  End: (_from, last) => last,
};

const counted = (n: number) => (n === 0 ? "No miss" : n === 1 ? "1 miss" : `${n} misses`);

/** `byStage` holds the eight stages in order, and at least one of them has a miss. */
export function MissChart({ byStage, mostMissed }: Pick<Metrics, "byStage" | "mostMissed">) {
  /** The stage whose sentence is shown: the one under the pointer or with the focus. */
  const [shown, setShown] = useState<number | null>(null);
  /** The one bar in the tab order; the arrow keys move between bars. */
  const [tabStop, setTabStop] = useState(0);
  const marks = useRef<(SVGGElement | null)[]>([]);

  const top = Math.max(1, ...byStage.map((row) => row.misses));
  const heightOf = (misses: number) => (misses > 0 ? Math.max(MIN_BAR, Math.round(PLOT * (misses / top))) : 0);

  function move(event: KeyboardEvent, from: number) {
    const to = KEYS[event.key]?.(from, byStage.length - 1);
    if (to === undefined || to < 0 || to >= byStage.length) return;
    event.preventDefault();
    marks.current[to]?.focus();
  }

  const shownRow = shown === null ? undefined : byStage[shown];
  // At either end the sentence opens toward the middle, so it stays on the page.
  const side = shown === 0 ? 0 : shown === byStage.length - 1 ? 1 : 0.5;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <svg
          role="group"
          aria-label="Misses by the stage that should have caught them. The arrow keys move between stages."
          width="100%"
          height={HEIGHT}
          className="block"
        >
          {byStage.map((row, i) => {
            const height = heightOf(row.misses);
            return (
              // A slot of its own for each stage: inside it, 50% is the middle of the stage's column.
              <svg key={row.stage} x={`${i * SLOT}%`} width={`${SLOT}%`} height={HEIGHT}>
                <g
                  ref={(mark) => {
                    marks.current[i] = mark;
                  }}
                  data-testid="miss-bar"
                  data-stage={row.stage}
                  data-count={row.misses}
                  role="img"
                  aria-label={`${row.name}: ${counted(row.misses).toLowerCase()}`}
                  tabIndex={i === tabStop ? 0 : -1}
                  className="group outline-none"
                  onPointerEnter={() => setShown(i)}
                  onPointerLeave={() => setShown((now) => (now === i ? null : now))}
                  onFocus={() => {
                    setShown(i);
                    setTabStop(i);
                  }}
                  onBlur={() => setShown((now) => (now === i ? null : now))}
                  onKeyDown={(event) => move(event, i)}
                >
                  {/* The whole slot answers the pointer, not only the painted bar. */}
                  <rect
                    x={0}
                    y={0}
                    width="100%"
                    height={HEIGHT}
                    strokeWidth={2}
                    className="fill-transparent group-hover:fill-accent group-focus-visible:fill-accent group-focus-visible:stroke-ring"
                  />
                  {height > 0 && (
                    // Drawn past the baseline, where the picture's edge cuts it square: only the data end is round.
                    <rect
                      x="50%"
                      y={HEIGHT - height}
                      width={BAR}
                      height={height + ROUND}
                      rx={ROUND}
                      transform={`translate(${-BAR / 2} 0)`}
                      className={BAR_FILL}
                    />
                  )}
                  <text
                    x="50%"
                    y={HEIGHT - height - 7}
                    textAnchor="middle"
                    className={cn(
                      "text-xs tabular-nums",
                      row.misses > 0 ? "fill-foreground font-medium" : "fill-muted-foreground",
                    )}
                  >
                    {row.misses}
                  </text>
                </g>
              </svg>
            );
          })}
          {/* The baseline, on the half pixel so that a 1px line is sharp. Drawn last, over the bars' feet. */}
          <line x1="0" x2="100%" y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} className="stroke-border" strokeWidth={1} />
        </svg>
        {shown !== null && shownRow && (
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute z-10 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-sm",
              side === 0.5 && "-translate-x-1/2",
              side === 1 && "-translate-x-full",
            )}
            style={{ left: `${(shown + side) * SLOT}%`, top: HEIGHT - heightOf(shownRow.misses) - 24 }}
          >
            <span className="font-medium">{counted(shownRow.misses)}</span>{" "}
            <span className="text-muted-foreground">
              {shownRow.misses === 0 ? "is logged against" : "that should have been caught at"} {shownRow.name}
            </span>
          </div>
        )}
      </div>
      <div aria-hidden className="grid grid-cols-8 text-xs text-muted-foreground">
        {byStage.map((row) => (
          <span
            key={row.stage}
            className={cn("px-1 text-center", row.stage === mostMissed && "font-medium text-foreground")}
          >
            <span className="tabular-nums">{row.stage}</span> {row.name}
          </span>
        ))}
      </div>
    </div>
  );
}

const CELL = "px-3 py-1.5";

/** The chart's numbers as text, for a reader who cannot use the chart. Closed until asked for. */
export function MissTable({ byStage }: Pick<Metrics, "byStage">) {
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        Show the stages as a table
      </summary>
      <div className="mt-2 w-fit overflow-hidden rounded-md border">
        <table className="border-collapse text-sm">
          <caption className="sr-only">Misses by the stage that should have caught them</caption>
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th scope="col" className={cn(CELL, "font-medium")}>
                Stage
              </th>
              <th scope="col" className={cn(CELL, "text-right font-medium")}>
                Misses
              </th>
            </tr>
          </thead>
          <tbody>
            {byStage.map((row) => (
              <tr
                key={row.stage}
                data-testid="miss-table-row"
                data-stage={row.stage}
                data-count={row.misses}
                className="border-b last:border-b-0"
              >
                <th scope="row" className={cn(CELL, "text-left font-normal")}>
                  <span className="text-muted-foreground tabular-nums">{row.stage}</span> {row.name}
                </th>
                <td className={cn(CELL, "text-right tabular-nums")}>{row.misses}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
