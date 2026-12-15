"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { axisTicks, tickLabel } from "../axis";
import { formatDay, formatUsd } from "../format";
import type { ActivityData } from "../types";

/*
 * The spend of each of the 30 days, drawn as plain SVG (PRD Addendum E). Widths are
 * percentages and heights are pixels, so the plot follows the page's width while its
 * text and corners keep their size. The numbers are also in the table under the chart.
 */

/** The height of the tallest possible bar. */
const PLOT = 168;
/** Room above the plot for the top tick's label. */
const HEAD = 8;
const HEIGHT = HEAD + PLOT;
/** A bar's share of its day's slot. At the page's widest a slot is 28px, so a bar stays under 24px. */
const BAR = 0.7;
const ROUND = 4;
/** A day with any spend is at least this tall, so it can be seen. */
const MIN_BAR = 2;
/** A date is written under every seventh day, counted back from the last. */
const LABEL_EVERY = 7;
/** This close to an edge, the tooltip opens toward the middle. */
const EDGE = 3;

/** One hue for the one series, validated against the light and the dark surface. */
const BAR_FILL = "fill-[oklch(0.45_0.16_265)] dark:fill-[oklch(0.66_0.14_265)]";

const KEYS: Record<string, (from: number, last: number) => number> = {
  ArrowLeft: (from) => from - 1,
  ArrowRight: (from) => from + 1,
  Home: () => 0,
  End: (_from, last) => last,
};

/** `days` has at least one day with spend. */
export function DayChart({ days }: { days: ActivityData["days"] }) {
  /** The day whose amount is shown: the one under the pointer or with the focus. */
  const [shown, setShown] = useState<number | null>(null);
  /** The one day in the tab order; the arrow keys move between days. */
  const [tabStop, setTabStop] = useState(days.length - 1);
  const marks = useRef<(SVGGElement | null)[]>([]);

  const ticks = axisTicks(Math.max(...days.map((day) => day.usd)));
  const top = ticks[ticks.length - 1] ?? 1;
  const slot = 100 / days.length;
  const yOf = (usd: number) => HEAD + PLOT * (1 - usd / top);
  const heightOf = (usd: number) => (usd > 0 ? Math.max(MIN_BAR, PLOT * (usd / top)) : 0);

  function move(event: KeyboardEvent, from: number) {
    const to = KEYS[event.key]?.(from, days.length - 1);
    if (to === undefined || to < 0 || to >= days.length) return;
    event.preventDefault();
    marks.current[to]?.focus();
  }

  const shownDay = shown === null ? undefined : days[shown];
  const side = shown === null || (shown >= EDGE && shown < days.length - EDGE) ? 0.5 : shown < EDGE ? 0 : 1;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex">
        <div aria-hidden className="relative w-12 shrink-0" style={{ height: HEIGHT }}>
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-2 -translate-y-1/2 text-xs leading-none text-muted-foreground tabular-nums"
              style={{ top: yOf(tick) }}
            >
              {tickLabel(tick, ticks)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg
            role="group"
            aria-label={`Spend of each day, ${formatDay(days[0]?.date ?? "")} to ${formatDay(days[days.length - 1]?.date ?? "")}. The arrow keys move between days.`}
            width="100%"
            height={HEIGHT}
            className="block"
          >
            {ticks.map((tick) => {
              // On the half pixel, so a 1px line is sharp; the baseline is the last row inside the picture.
              const y = Math.min(HEIGHT - 0.5, Math.round(yOf(tick)) + 0.5);
              return <line key={tick} x1="0" x2="100%" y1={y} y2={y} className="stroke-border" strokeWidth={1} />;
            })}
            {days.map((day, i) => {
              const height = heightOf(day.usd);
              return (
                <g
                  key={day.date}
                  ref={(mark) => {
                    marks.current[i] = mark;
                  }}
                  data-testid="usage-day"
                  data-date={day.date}
                  data-usd={day.usd}
                  role="img"
                  aria-label={`${formatDay(day.date)}: ${formatUsd(day.usd)}`}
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
                    x={`${i * slot}%`}
                    width={`${slot}%`}
                    y={0}
                    height={HEIGHT}
                    strokeWidth={2}
                    className="fill-transparent group-hover:fill-accent group-focus-visible:fill-accent group-focus-visible:stroke-ring"
                  />
                  {height > 0 && (
                    // Drawn past the baseline, where the picture's edge cuts it square: only the data end is round.
                    <rect
                      x={`${(i + (1 - BAR) / 2) * slot}%`}
                      width={`${BAR * slot}%`}
                      y={HEIGHT - height}
                      height={height + ROUND}
                      rx={ROUND}
                      className={BAR_FILL}
                    />
                  )}
                </g>
              );
            })}
          </svg>
          {shown !== null && shownDay && (
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute z-10 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-sm",
                side === 0.5 && "-translate-x-1/2",
                side === 1 && "-translate-x-full",
              )}
              style={{ left: `${(shown + side) * slot}%`, top: HEIGHT - heightOf(shownDay.usd) - 6 }}
            >
              <span className="font-medium tabular-nums">{formatUsd(shownDay.usd)}</span>{" "}
              <span className="text-muted-foreground">{formatDay(shownDay.date)}</span>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="relative ml-12 h-4 text-xs text-muted-foreground">
        {days.map(
          (day, i) =>
            (days.length - 1 - i) % LABEL_EVERY === 0 && (
              <span
                key={day.date}
                className="absolute -translate-x-1/2 leading-none whitespace-nowrap"
                style={{ left: `${(i + 0.5) * slot}%` }}
              >
                {formatDay(day.date)}
              </span>
            ),
        )}
      </div>
    </div>
  );
}
