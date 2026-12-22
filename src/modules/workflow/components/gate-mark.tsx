import { cn } from "@/lib/utils";
import { STAGE_STATES, STATE_WORDS, type StageState } from "../method";

/**
 * The mark of a stage's state. The five differ in shape as well as colour, and one rule
 * holds across them: only a fact from GitHub fills a mark. What the hooks report stays a ring.
 */

/** The colour of a mark, by state. */
const MARK: Record<StageState, string> = {
  not_started: "text-muted-foreground/45",
  reported: "text-foreground/80",
  waiting: "text-[oklch(0.64_0.15_68)] dark:text-[oklch(0.8_0.14_80)]",
  failed: "text-destructive",
  verified: "text-[oklch(0.55_0.14_152)] dark:text-[oklch(0.76_0.15_152)]",
};

/** The colour of a state's word. Darker than its mark where the mark's colour is too light to read as text. */
export const STATE_TEXT: Record<StageState, string> = {
  not_started: "text-muted-foreground",
  reported: "text-foreground",
  waiting: "text-[oklch(0.46_0.11_68)] dark:text-[oklch(0.82_0.13_80)]",
  failed: "text-destructive",
  verified: "text-[oklch(0.43_0.12_152)] dark:text-[oklch(0.78_0.14_152)]",
};

export function GateMark({ state, size = 10, className }: { state: StageState; size?: number; className?: string }) {
  // Each mark has the card's colour behind it, so the rail it sits on does not show through.
  const ground = "var(--card)";
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden className={cn("shrink-0", MARK[state], className)}>
      <circle cx="6" cy="6" r="5.6" fill={ground} />
      {state === "not_started" && <circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" strokeWidth="1.2" />}
      {state === "reported" && (
        <>
          <circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="6" cy="6" r="1.7" fill="currentColor" />
        </>
      )}
      {state === "waiting" && (
        <>
          <circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M6 1.7a4.3 4.3 0 0 1 0 8.6z" fill="currentColor" />
        </>
      )}
      {state === "failed" && (
        <path d="M2.4 2.4l7.2 7.2M9.6 2.4l-7.2 7.2" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      )}
      {state === "verified" && <circle cx="6" cy="6" r="5.2" fill="currentColor" />}
    </svg>
  );
}

/** What each mark means, under the board. */
export function GateLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {[...STAGE_STATES].reverse().map((state) => (
          <li key={state} className="flex items-center gap-1.5">
            <GateMark state={state} size={11} />
            {STATE_WORDS[state]}
          </li>
        ))}
      </ul>
      <p>Only GitHub fills a mark. A ring with a dot is the hooks&rsquo; word for it, and no more.</p>
    </div>
  );
}
