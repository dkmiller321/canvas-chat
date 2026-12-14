"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fitsUnderCap, formatUsd } from "../cost";
import type { VideoStatus } from "../models";
import { IDEA_MAX, IDEA_MIN, PRESETS, SHAPES, type AspectRatio, type Preset } from "../presets";
import { errorOf, postJson } from "./api";
import { CapMessage } from "./spend";

export type ClipDraft = { idea: string; aspectRatio: AspectRatio; preset: Preset };

type Props = {
  status: VideoStatus;
  /** What the form starts with: the defaults, or a clip the user is starting again from. */
  initial: ClipDraft;
  /** Called when the server's answer means the status on screen is out of date. */
  onStale: () => void;
};

const IDEA_RULE = `Describe the clip in ${IDEA_MIN} to ${IDEA_MAX} characters.`;

/** The shape, drawn in its own proportions. */
const GLYPH: Record<AspectRatio, string> = { "9:16": "h-6 w-3.5", "16:9": "h-3.5 w-6", "1:1": "size-5" };

const option =
  "flex cursor-pointer items-center gap-2.5 rounded-md border bg-background px-3 py-2 text-sm has-checked:border-foreground has-checked:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring";

/** The idea, its shape and its camera move (V2). Submitting makes the clip and opens it. */
export function ClipForm({ status, initial, onStale }: Props) {
  const router = useRouter();
  const [idea, setIdea] = useState(initial.idea);
  const [aspectRatio, setAspectRatio] = useState(initial.aspectRatio);
  const [preset, setPreset] = useState(initial.preset);
  const [ideaError, setIdeaError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stillUsd = status.estimates.still;
  const overCap = !fitsUnderCap(status.spend.last24h, stillUsd, status.spend.cap);
  const length = idea.trim().length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    if (length < IDEA_MIN || length > IDEA_MAX) return setIdeaError(IDEA_RULE);
    setSubmitting(true);
    const res = await postJson("/api/video/clips", { idea, aspectRatio, preset });
    if (res.ok) {
      const { id } = (await res.json()) as { id: string };
      return router.push(`/video/${id}`);
    }
    setSubmitting(false);
    const message = await errorOf(res, "The clip could not be started.");
    if (res.status === 400) return setIdeaError(message);
    // The cap was reached, or a model stopped being usable, since the page loaded.
    setSubmitError(message);
    onStale();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="clip-idea" className="text-sm font-medium">
          Your idea
        </label>
        <textarea
          id="clip-idea"
          data-testid="clip-idea"
          value={idea}
          onChange={(e) => {
            setIdea(e.target.value);
            setIdeaError(null);
          }}
          rows={3}
          placeholder="A red fox trotting through fresh snow at dawn"
          aria-invalid={ideaError !== null}
          aria-describedby="clip-idea-help"
          className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
        />
        <div id="clip-idea-help" className="flex items-start justify-between gap-4 text-xs">
          {ideaError ? (
            <p data-testid="clip-idea-error" role="alert" className="text-sm text-destructive">
              {ideaError}
            </p>
          ) : (
            <p className="text-muted-foreground">
              One subject, one place, one thing happening. The app writes the detailed prompts from it.
            </p>
          )}
          <span className={cn("shrink-0 tabular-nums text-muted-foreground", length > IDEA_MAX && "text-destructive")}>
            {length} / {IDEA_MAX}
          </span>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Shape</legend>
        <div className="flex flex-wrap gap-2">
          {SHAPES.map((shape) => (
            <label key={shape.value} className={option}>
              <input
                type="radio"
                name="clip-shape"
                data-testid={`clip-shape-${shape.slug}`}
                value={shape.value}
                checked={aspectRatio === shape.value}
                onChange={() => setAspectRatio(shape.value)}
                className="accent-foreground"
              />
              <span aria-hidden className="flex size-6 items-center justify-center">
                <span className={cn("rounded-[2px] border-2 border-current", GLYPH[shape.value])} />
              </span>
              <span>
                {shape.label} <span className="text-muted-foreground">{shape.value}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Camera move</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PRESETS.map((move) => (
            <label key={move.value} className={cn(option, "items-start")}>
              <input
                type="radio"
                name="clip-preset"
                data-testid={`clip-preset-${move.value}`}
                value={move.value}
                checked={preset === move.value}
                onChange={() => setPreset(move.value)}
                className="mt-1 accent-foreground"
              />
              <span className="flex flex-col">
                <span>{move.label}</span>
                <span className="text-xs text-muted-foreground">{move.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button data-testid="clip-submit" type="submit" disabled={submitting || overCap}>
            {submitting ? "Starting…" : "Make the still"}
          </Button>
          <p data-testid="still-cost" data-usd={stillUsd ?? ""} className="text-sm text-muted-foreground">
            {stillUsd === null
              ? "This image model has no list price, so the cost of a still is not known in advance."
              : `A still costs about ${formatUsd(stillUsd)}. No video is made until you approve the still.`}
          </p>
        </div>
        {overCap ? <CapMessage what="A still" spend={status.spend} /> : null}
        {submitError ? (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        ) : null}
      </div>
    </form>
  );
}
