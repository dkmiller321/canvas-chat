"use client";

import { Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCost } from "@/modules/evals/compare";
import type { ModelInfo } from "@/modules/evals/models";
import type { RunPlan } from "@/modules/evals/plan";
import type { SuiteOutline } from "@/modules/evals/suite";
import { cn } from "@/lib/utils";
import { errorOf, postJson } from "./api";

export type RunRequest = { models: string[]; groups: string[]; attemptsPerCase: number; costCap: number };

type Props = {
  suite: SuiteOutline;
  defaultModel: string;
  allowedModels: string[];
  /** A run is active: only one may be (M9). */
  busy: boolean;
  /** Start a run. Resolves to the reason when the server refuses it. */
  onStart: (request: RunRequest) => Promise<string | null>;
};

/** An estimate, with the inputs it was made for: it is current only while they are the ones on screen. */
type Estimate = {
  models: string[];
  groups: string[];
  attempts: number;
  perModel: RunPlan["estimate"];
  error: string | null;
};

const MAX_MODELS = 4;
const field =
  "h-9 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function RunForm({ suite, defaultModel, allowedModels, busy, onStart }: Props) {
  const [models, setModels] = useState([defaultModel]);
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [groups, setGroups] = useState(() => suite.groups.map((g) => g.id));
  const [attemptsText, setAttemptsText] = useState("3");
  const [capText, setCapText] = useState("2");
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const attempts = Number(attemptsText);
  const attemptsOk = Number.isInteger(attempts) && attempts >= 1 && attempts <= 10;
  const cap = Number(capText);
  const capOk = capText.trim() !== "" && cap > 0;
  const canEstimate = models.length > 0 && groups.length > 0 && attemptsOk;

  useEffect(() => {
    if (!canEstimate) return;
    let stale = false;
    void postJson("/api/evals/estimate", { models, groups, attemptsPerCase: attempts }).then(async (res) => {
      const perModel = res.ok ? ((await res.json()) as { models: RunPlan["estimate"] }).models : [];
      const error = res.ok ? null : await errorOf(res, "The estimate could not be worked out.");
      if (!stale) setEstimate({ models, groups, attempts, perModel, error });
    });
    return () => {
      stale = true;
    };
  }, [models, groups, attempts, canEstimate]);

  const current =
    canEstimate && estimate?.models === models && estimate.groups === groups && estimate.attempts === attempts
      ? estimate
      : null;
  const known = current?.perModel.reduce((sum, e) => sum + (e.cost ?? 0), 0) ?? 0;
  const unpriced = current?.perModel.filter((e) => e.cost === null).map((e) => e.id) ?? [];
  const overCap = current !== null && capOk && known > cap;
  const canRun = current !== null && !current.error && capOk && !overCap && !busy && !starting;

  async function addModel(e: React.FormEvent) {
    e.preventDefault();
    const id = draft.trim();
    if (models.includes(id)) return setModelError(`${id} is already selected.`);
    setChecking(true);
    const res = await fetch(`/api/evals/models?id=${encodeURIComponent(id)}`);
    setChecking(false);
    if (!res.ok) return setModelError(await errorOf(res, `${id} could not be checked.`));
    const model = (await res.json()) as ModelInfo;
    if (!model.supportsTools) return setModelError(`${id} does not support tool calling, which the app needs.`);
    setModels((list) => [...list, id]);
    // Only what was added is cleared: the next id may already be typed while this one was checked.
    setDraft((typed) => (typed.trim() === id ? "" : typed));
    setModelError(null);
  }

  async function start() {
    setStarting(true);
    setStartError(await onStart({ models, groups, attemptsPerCase: attempts, costCap: cap }));
    setStarting(false);
  }

  /** Why Run is unavailable, when the reason is not already on screen. */
  const blocker = busy
    ? "A run is in progress. Only one runs at a time."
    : models.length === 0
      ? "Add a model to test."
      : groups.length === 0
        ? "Choose at least one task group."
        : !attemptsOk
          ? "Attempts per case is a whole number from 1 to 10."
          : !capOk
            ? "The spending cap must be above $0."
            : null;

  return (
    <section aria-labelledby="eval-new-run" className="flex flex-col gap-6 rounded-lg border bg-card p-5">
      <h2 id="eval-new-run" className="text-base font-semibold">
        New run
      </h2>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Models</h3>
        <div className="flex flex-wrap items-center gap-2">
          <ul className="contents">
            {models.map((id) => (
              <li
                key={id}
                data-testid="eval-model"
                data-model-id={id}
                className="flex h-9 items-center gap-1 rounded-md border bg-background pr-1 pl-3 font-mono text-xs"
              >
                {id}
                <Button
                  data-testid="eval-model-remove"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${id}`}
                  onClick={() => setModels((list) => list.filter((m) => m !== id))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <form onSubmit={addModel} className="flex items-center gap-2">
            <label className="sr-only" htmlFor="eval-model-input">
              Model id
            </label>
            <input
              id="eval-model-input"
              data-testid="eval-model-input"
              list="eval-allowed-models"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setModelError(null);
              }}
              placeholder="provider/model-id"
              autoComplete="off"
              spellCheck={false}
              className={cn(field, "w-64 font-mono text-xs")}
            />
            <datalist id="eval-allowed-models">
              {allowedModels
                .filter((m) => !models.includes(m))
                .map((m) => (
                  <option key={m} value={m} />
                ))}
            </datalist>
            <Button
              data-testid="eval-model-add"
              type="submit"
              variant="outline"
              disabled={models.length >= MAX_MODELS || checking || !draft.trim()}
            >
              Add
            </Button>
          </form>
        </div>
        {modelError ? (
          <p data-testid="eval-model-error" role="alert" className="text-sm text-destructive">
            {modelError}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Up to four: any model you already use, or any OpenRouter model id that supports tool calling. The first one
            is the baseline the others are compared with.
          </p>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Task groups</legend>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 lg:grid-cols-3">
          {suite.groups.map((g) => (
            <label key={g.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                data-testid="eval-group"
                data-group-id={g.id}
                checked={groups.includes(g.id)}
                onChange={(e) =>
                  // Rebuilt from the suite, so the list stays in suite order.
                  setGroups(
                    suite.groups
                      .map((x) => x.id)
                      .filter((id) => (id === g.id ? e.target.checked : groups.includes(id))),
                  )
                }
                className="size-4 accent-primary"
              />
              {g.name}
              <span className="text-xs text-muted-foreground">
                {g.cases.length} cases{g.role === "task" && " · task model"}
              </span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Each group is one way the app calls a model. Titles and quick actions use the task model; the rest use the
          default model.
        </p>
        <p data-testid="eval-limit-note" className="text-xs text-muted-foreground">
          Sequence diagrams are not tested: the app converts them in the browser, where a run cannot check them.
        </p>
      </fieldset>

      <div className="flex flex-wrap gap-6">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Attempts per case
          <input
            data-testid="eval-attempts"
            type="number"
            min={1}
            max={10}
            step={1}
            value={attemptsText}
            onChange={(e) => setAttemptsText(e.target.value)}
            className={cn(field, "w-24 font-normal")}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Spending cap ($)
          <input
            data-testid="eval-cap"
            type="number"
            min={0}
            step="any"
            value={capText}
            onChange={(e) => setCapText(e.target.value)}
            className={cn(field, "w-24 font-normal")}
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Estimate</h3>
        <ul className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          {models.map((id) => {
            // The last numbers stay up, dimmed, while new ones are worked out.
            const e = estimate?.perModel.find((x) => x.id === id);
            return (
              <li
                key={id}
                data-testid="eval-estimate"
                data-model-id={id}
                data-calls={e?.calls}
                className={cn("col-span-full grid grid-cols-subgrid", !current && "opacity-60")}
              >
                <span className="font-mono text-xs leading-5">{id}</span>
                <span className="text-muted-foreground">
                  {e
                    ? `${e.calls} model calls · ${e.cost === null ? "cost unknown" : `about ${formatCost(e.cost)}`}`
                    : "Estimating…"}
                </span>
              </li>
            );
          })}
        </ul>
        {current?.error && (
          <p role="alert" className="text-sm text-destructive">
            {current.error}
          </p>
        )}
        {unpriced.length > 0 && (
          <p className="text-xs text-muted-foreground">
            No published price for {unpriced.join(", ")}, so it is not in the estimate. The cap still applies to what
            the run is charged.
          </p>
        )}
        {overCap && (
          <p data-testid="eval-cap-warning" role="alert" className="text-sm text-destructive">
            The estimate ({formatCost(known)}) is above the cap. Raise the cap, or test fewer models, groups or
            attempts.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          An estimate, from published prices and a fixed allowance for each reply. Retries are not in it; the run stops
          when what it has been charged reaches the cap.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Button data-testid="eval-run" disabled={!canRun} onClick={start}>
          <Play /> Run
        </Button>
        {startError ? (
          <p role="alert" className="text-sm text-destructive">
            {startError}
          </p>
        ) : (
          blocker && <p className="text-sm text-muted-foreground">{blocker}</p>
        )}
      </div>
    </section>
  );
}
