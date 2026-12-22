"use client";

import { ArrowUpRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STATE_WORDS } from "../method";
import type { FeatureView, StageView } from "../types";
import { DETAIL_ID } from "./board-view";
import { GateMark, STATE_TEXT } from "./gate-mark";
import { Sentence } from "./sentence";

const PULL_WORDS = { open: "open", merged: "merged", closed: "closed without merging" } as const;

const external = { target: "_blank", rel: "noopener noreferrer" } as const;
const linkClass =
  "inline-flex items-center gap-0.5 rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** One stage of the opened card: its state in words, the sentence that says why, and the page on GitHub that shows it. */
function StageRow({ stage }: { stage: StageView }) {
  return (
    <li
      data-testid="stage-row"
      data-stage={stage.stage}
      data-state={stage.state}
      className="grid grid-cols-[9rem_9rem_minmax(0,1fr)] items-baseline gap-x-4 gap-y-0.5 py-2 text-sm max-md:grid-cols-[minmax(0,1fr)_auto]"
    >
      <span className="flex items-baseline gap-2 font-medium">
        <span className="w-3 text-muted-foreground tabular-nums">{stage.stage}</span>
        {stage.name}
      </span>
      <span className={cn("flex items-center gap-1.5 font-medium", STATE_TEXT[stage.state])}>
        <GateMark state={stage.state} size={12} />
        {STATE_WORDS[stage.state]}
      </span>
      <span className="min-w-0 text-muted-foreground max-md:col-span-2">
        <Sentence text={stage.detail} />{" "}
        {stage.reported && stage.state !== "reported" && <span>The hooks reported work on it too. </span>}
        {stage.evidence && (
          <a data-testid="stage-evidence" href={stage.evidence.url} {...external} className={linkClass}>
            {stage.evidence.label}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
        )}
      </span>
    </li>
  );
}

/**
 * The opened card (W14): each stage with its state, its sentence and its evidence, and
 * the feature's pull request. `children` is what a later part of the page adds below.
 */
export function FeatureDetail({
  feature,
  onClose,
  children,
}: {
  feature: FeatureView;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <section
      id={DETAIL_ID}
      data-testid="feature-detail"
      data-feature-key={feature.key}
      aria-label={`${feature.title}, stage by stage`}
      className="rounded-lg border bg-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold wrap-anywhere">{feature.title}</h2>
          <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
            <span>
              Key <code className="font-mono text-foreground">{feature.key}</code>
            </span>
            <span>
              Branch <code className="font-mono text-foreground">{feature.branch}</code>
            </span>
            {feature.pr ? (
              <a data-testid="feature-pr" href={feature.pr.url} {...external} className={linkClass}>
                Pull request {feature.pr.number}, {PULL_WORDS[feature.pr.state]}
                <ArrowUpRight aria-hidden className="size-3.5" />
              </a>
            ) : (
              <span>No pull request</span>
            )}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>
      <ol className="divide-y px-4">
        {feature.stages.map((stage) => (
          <StageRow key={stage.stage} stage={stage} />
        ))}
      </ol>
      {children}
    </section>
  );
}
