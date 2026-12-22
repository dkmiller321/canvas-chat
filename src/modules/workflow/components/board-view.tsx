"use client";

import { cn } from "@/lib/utils";
import { count } from "../format";
import { STAGE_NAME, STAGE_NUMBERS, STATE_WORDS } from "../method";
import type { FeatureView } from "../types";
import { GateMark, STATE_TEXT } from "./gate-mark";

/** The id of the opened card's panel, which the open card names as the thing it opened. */
export const DETAIL_ID = "workflow-feature-detail";

/** The id of a feature's card, so the keyboard can be put back on it when its panel closes. */
export const cardId = (key: string) => `workflow-card-${key}`;

/** A feature's card: its title and key, its eight gates on a rail, and how many of them need the owner. */
function FeatureCard({ feature, open, onOpen }: { feature: FeatureView; open: boolean; onOpen: () => void }) {
  const { failed, waiting } = feature.attention;
  return (
    <button
      type="button"
      id={cardId(feature.key)}
      data-testid="feature-card"
      data-feature-key={feature.key}
      data-stage={feature.currentStage}
      data-failed={failed}
      data-waiting={waiting}
      aria-expanded={open}
      aria-controls={open ? DETAIL_ID : undefined}
      onClick={onOpen}
      className={cn(
        "flex w-full flex-col gap-2 rounded-md border bg-card px-2 py-2 text-left outline-none transition-colors hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring",
        open && "border-primary ring-1 ring-primary",
      )}
    >
      <span className="flex flex-col">
        <span className="text-[13px] leading-snug font-medium wrap-anywhere">{feature.title}</span>
        {feature.title !== feature.key && (
          <span className="truncate font-mono text-[11px] text-muted-foreground">{feature.key}</span>
        )}
      </span>
      <span className="relative flex items-center justify-between before:absolute before:inset-x-1 before:top-1/2 before:h-px before:bg-border">
        {feature.stages.map((stage) => (
          <span
            key={stage.stage}
            data-testid="gate"
            data-stage={stage.stage}
            data-state={stage.state}
            role="img"
            aria-label={`${stage.name}: ${STATE_WORDS[stage.state]}`}
            title={`${stage.stage} ${stage.name}: ${STATE_WORDS[stage.state]}`}
            className="relative flex"
          >
            <GateMark state={stage.state} />
          </span>
        ))}
      </span>
      {(failed > 0 || waiting > 0) && (
        <span className="flex flex-col text-[11px] leading-tight font-medium">
          {failed > 0 && <span className={STATE_TEXT.failed}>{failed} failed</span>}
          {waiting > 0 && <span className={STATE_TEXT.waiting}>{waiting} waiting on you</span>}
        </span>
      )}
    </button>
  );
}

/**
 * The board (W13): eight columns in the method's order, and each feature's card in the
 * column of the stage it has reached.
 */
export function BoardView({
  features,
  openKey,
  onOpen,
}: {
  features: FeatureView[];
  openKey: string | null;
  onOpen: (key: string) => void;
}) {
  return (
    <div data-testid="board" className="overflow-x-auto rounded-lg border bg-muted/40">
      <ol className="grid min-h-48 grid-cols-[repeat(8,minmax(7.25rem,1fr))] divide-x">
        {STAGE_NUMBERS.map((stage) => {
          const cards = features.filter((feature) => feature.currentStage === stage);
          return (
            <li
              key={stage}
              data-testid="board-column"
              data-stage={stage}
              data-count={cards.length}
              aria-label={`${STAGE_NAME[stage]}, ${count(cards.length, "feature")}`}
              className="flex min-w-0 flex-col"
            >
              <h3 className="flex items-baseline gap-1.5 border-b px-2 py-2 text-xs font-medium">
                <span className="text-muted-foreground tabular-nums">{stage}</span>
                <span className="min-w-0 flex-1 truncate">{STAGE_NAME[stage]}</span>
                {cards.length > 0 && (
                  // In a pill, so the count of cards is not read as a second stage number.
                  <span className="rounded-full bg-foreground/10 px-1.5 text-[11px] leading-4 tabular-nums">
                    {cards.length}
                  </span>
                )}
              </h3>
              <ul className="flex flex-col gap-1.5 p-1.5">
                {cards.map((feature) => (
                  <li key={feature.id}>
                    <FeatureCard feature={feature} open={feature.key === openKey} onOpen={() => onOpen(feature.key)} />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
