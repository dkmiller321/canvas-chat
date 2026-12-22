"use client";

import { ArrowUpRight, X } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STAGE_NAME, STAGE_NUMBERS, type StageNo, type StageState } from "../method";
import type { FeatureView, MissFix, MissState, MissView } from "../types";
import { Field, FormError, TextInput, selectClass } from "./fields";
import { GateMark, STATE_TEXT } from "./gate-mark";
import { addMiss, changeMiss, removeFeature, removeMiss } from "./writes";

/** A miss's state in words, and the gate mark that stands for it: filled only once GitHub shows the fix merged. */
const MISS: Record<MissState, { words: string; mark: StageState }> = {
  open: { words: "Open", mark: "waiting" },
  closed: { words: "Closed", mark: "verified" },
  unknown: { words: "Not known", mark: "not_started" },
};

const NOT_A_NUMBER = "A pull request is named by its number, such as 12.";

/**
 * What a number field holds: a number, nothing, or text that is no number. The browser
 * gives that last kind as an empty value, so it is told apart by the field's own validity.
 */
function pullOf(field: HTMLInputElement | null, text: string): number | null | "unreadable" {
  if (field?.validity.badInput) return "unreadable";
  return text.trim() === "" ? null : Number(text);
}

/** Names the pull request of a miss that was logged without one (W16). */
function NamePull({ miss, onNamed }: { miss: MissView; onNamed: () => Promise<void> }) {
  const [pr, setPr] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const pull = pullOf(field.current, pr);
    if (pull === null || pull === "unreadable") return setError(NOT_A_NUMBER);
    setSending(true);
    const done = await changeMiss(miss.id, pull);
    if (done.ok) await onNamed();
    else setError(done.error);
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-2 text-muted-foreground">
        Its pull request
        <input
          ref={field}
          type="number"
          min={1}
          inputMode="numeric"
          value={pr}
          onChange={(event) => setPr(event.target.value)}
          className={cn(selectClass, "h-7 w-20 px-2 tabular-nums")}
        />
      </label>
      <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={sending}>
        Name it
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </form>
  );
}

function MissItem({
  miss,
  onChanged,
  onRemoved,
}: {
  miss: MissView;
  onChanged: () => Promise<void>;
  onRemoved: () => Promise<void>;
}) {
  const { words, mark } = MISS[miss.state];
  const item = useRef<HTMLLIElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm("Remove this miss? It leaves the loop metrics too.")) return;
    const done = await removeMiss(miss.id);
    if (done.ok) return onRemoved();
    setError(done.error);
    // It may be gone already, removed somewhere else: the board says which.
    await onChanged();
  }

  return (
    <li
      ref={item}
      tabIndex={-1}
      data-testid="miss-item"
      data-state={miss.state}
      data-stage={miss.stage}
      className="grid grid-cols-[9rem_minmax(0,1fr)_auto] items-start gap-x-4 rounded-sm py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:grid-cols-[minmax(0,1fr)_auto]"
    >
      <span className={cn("flex items-center gap-1.5 font-medium max-md:col-span-2", STATE_TEXT[mark])}>
        <GateMark state={mark} size={12} />
        {words}
      </span>
      <div className="min-w-0">
        <p className="wrap-anywhere">{miss.what}</p>
        <p className="text-muted-foreground">
          {STAGE_NAME[miss.stage]} should have caught it. The fix is a {miss.fix}
          {miss.pr !== null && miss.url ? (
            <>
              , in{" "}
              <a
                href={miss.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                pull request {miss.pr}
                <ArrowUpRight aria-hidden className="size-3.5" />
              </a>
              {miss.state === "closed" && ", which is merged"}
              {miss.state === "open" && ", which is not merged"}.
            </>
          ) : (
            ", and no pull request adds it yet."
          )}
        </p>
        {miss.pr === null && (
          <NamePull
            miss={miss}
            onNamed={() => {
              // The field and its button go once the miss has its pull request: the miss itself takes the keyboard.
              item.current?.focus();
              return onChanged();
            }}
          />
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        data-testid="miss-delete"
        aria-label={`Remove the miss: ${miss.what}`}
        onClick={remove}
      >
        <X aria-hidden />
      </Button>
    </li>
  );
}

/** The form that logs a miss (W16): what was missed, the stage that should have caught it, the kind of fix and its pull request. */
function MissForm({ featureId, onChanged }: { featureId: string; onChanged: () => Promise<void> }) {
  const [what, setWhat] = useState("");
  const [stage, setStage] = useState<StageNo>(5);
  const [fix, setFix] = useState<MissFix>("test");
  const [pr, setPr] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fixName = useId();
  const prField = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const pull = pullOf(prField.current, pr);
    if (pull === "unreadable") return setError(NOT_A_NUMBER);
    setSending(true);
    const done = await addMiss(featureId, { what, stage, fix, pr: pull });
    if (done.ok) {
      setError(null);
      setWhat("");
      setPr("");
      // The form waits for the board, so the miss is on the page before another can be logged.
      await onChanged();
    } else {
      setError(done.error);
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-x-4 gap-y-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label="What was missed">
          <TextInput
            data-testid="miss-what"
            value={what}
            onChange={(event) => setWhat(event.target.value)}
            placeholder="The export dropped the header row"
          />
        </Field>
        <Field label="The stage that should have caught it">
          <select
            data-testid="miss-stage"
            value={stage}
            onChange={(event) => setStage(Number(event.target.value) as StageNo)}
            className={selectClass}
          >
            {STAGE_NUMBERS.map((n) => (
              <option key={n} value={n}>
                {n} {STAGE_NAME[n]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1 font-medium">The fix is</legend>
          <div className="flex h-8 items-center gap-4">
            {(["test", "rule"] as const).map((kind) => (
              <label key={kind} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={fixName}
                  data-testid={`miss-fix-${kind}`}
                  checked={fix === kind}
                  onChange={() => setFix(kind)}
                  className="accent-primary"
                />
                a {kind}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label="Pull request"
          hint="The one that adds the test or the rule. It can be named later."
          className="w-64"
        >
          <input
            ref={prField}
            type="number"
            min={1}
            inputMode="numeric"
            data-testid="miss-pr"
            value={pr}
            onChange={(event) => setPr(event.target.value)}
            className={cn(selectClass, "w-28 px-2.5 tabular-nums")}
          />
        </Field>
      </div>
      {error && <FormError testId="miss-error">{error}</FormError>}
      <div>
        <Button type="submit" size="sm" variant="outline" data-testid="miss-submit" disabled={sending}>
          Log the miss
        </Button>
      </div>
    </form>
  );
}

/**
 * What the opened card holds below its stages: the feature's misses, oldest first, the
 * form that logs one, and the way to remove the feature. After each change the board is
 * read again, since a miss moves stage 7 and the metrics.
 */
export function Misses({
  feature,
  onChanged,
  onRemoved,
}: {
  feature: FeatureView;
  /** After a miss was logged, changed or removed: reads the board again, and ends when it is read. */
  onChanged: () => Promise<void>;
  /** After the feature itself was removed. */
  onRemoved: () => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    const sure = window.confirm(
      `Remove ${feature.title} from the board? Its logged misses go with it. The events its branch reported stay in the log.`,
    );
    if (!sure) return;
    const done = await removeFeature(feature.id);
    if (done.ok) return onRemoved();
    setError(done.error);
    await onChanged();
  }

  return (
    <>
      <div className="border-t px-4 py-3">
        <h3 ref={heading} tabIndex={-1} className="text-sm font-semibold outline-none">
          Misses
        </h3>
        <p className="mb-1 max-w-prose text-sm text-muted-foreground">
          Something that got through. Each one stays open until the pull request that adds its test or rule is merged.
        </p>
        {feature.misses.length > 0 && (
          <ol className="mb-3 divide-y border-y">
            {feature.misses.map((miss) => (
              <MissItem
                key={miss.id}
                miss={miss}
                onChanged={onChanged}
                onRemoved={() => {
                  // The miss and its button are gone: the list's heading takes the keyboard.
                  heading.current?.focus();
                  return onChanged();
                }}
              />
            ))}
          </ol>
        )}
        <div className={cn(feature.misses.length === 0 && "mt-3")}>
          <MissForm featureId={feature.id} onChanged={onChanged} />
        </div>
      </div>
      <div className="flex items-center justify-end gap-3 border-t px-4 py-2">
        {error && (
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
        )}
        <Button variant="ghost" size="sm" data-testid="feature-delete" className="text-destructive" onClick={remove}>
          Remove this feature
        </Button>
      </div>
    </>
  );
}
