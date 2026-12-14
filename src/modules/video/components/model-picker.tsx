"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatUsd } from "../cost";
import type { ModelsInUse, VideoModels } from "../models";
import type { ModelEntry, ModelRole } from "../types";
import { errorOf, loadModels, postJson } from "./api";

type Props = {
  /** The two models in use. The lists are read when one is opened. */
  models: ModelsInUse;
  /** The length of a clip, which the video price is for. */
  seconds: number;
  /** Called with the server's answer after a switch, so prices elsewhere on the page follow. */
  onChanged: (next: ModelsInUse) => void;
};

const ROLES: ModelRole[] = ["image", "video"];
const LABEL: Record<ModelRole, string> = { image: "Still", video: "Video" };

/** The image model and the video model in use, with their list prices, and a way to switch either (V16). */
export function ModelPicker({ models, seconds, onChanged }: Props) {
  const [open, setOpen] = useState<ModelRole | null>(null);
  const [lists, setLists] = useState<VideoModels | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unit: Record<ModelRole, string> = { image: "a still", video: `a ${seconds}-second clip` };
  const price = (role: ModelRole, usd: number | null) =>
    usd === null ? "no list price" : `${formatUsd(usd)} ${unit[role]}`;

  async function choose(role: ModelRole, model: string | null) {
    setBusy(true);
    setError(null);
    const res = await postJson("/api/video/models", { role, model });
    setBusy(false);
    if (!res.ok) return setError(await errorOf(res, "The model could not be changed."));
    setOpen(null);
    show((await res.json()) as VideoModels);
  }

  function show(next: VideoModels) {
    setLists(next);
    onChanged(next);
  }

  async function toggle(role: ModelRole) {
    setError(null);
    if (open === role) return setOpen(null);
    setOpen(role);
    // Read again each time a list is opened: the provider's lists and prices change.
    const next = await loadModels();
    if (next) show(next);
    else setError("The lists of models could not be read from the app. Try again.");
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col divide-y rounded-lg border">
        {ROLES.map((role) => {
          const inUse = models[role];
          const listId = `video-model-list-${role}`;
          return (
            <li key={role} className="flex flex-col gap-3 px-4 py-3">
              <div
                data-testid="video-model"
                data-role={role}
                data-model-id={inUse.current ?? ""}
                data-usd={inUse.usd ?? ""}
                className="flex flex-wrap items-center gap-x-4 gap-y-2"
              >
                <span className="w-12 text-muted-foreground">{LABEL[role]}</span>
                <span className="font-mono text-xs break-all">{inUse.current ?? "not set"}</span>
                <span className="text-muted-foreground tabular-nums">
                  {inUse.current ? price(role, inUse.usd) : null}
                </span>
                <span className="ml-auto flex gap-2">
                  {inUse.saved ? (
                    <Button
                      data-testid="video-model-default"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void choose(role, null)}
                    >
                      Use the default
                    </Button>
                  ) : null}
                  <Button
                    data-testid="video-model-change"
                    variant="outline"
                    size="sm"
                    aria-expanded={open === role}
                    aria-controls={listId}
                    onClick={() => void toggle(role)}
                  >
                    {open === role ? "Close" : "Change"}
                  </Button>
                </span>
              </div>
              {open === role ? (
                <Options
                  id={listId}
                  label={`${LABEL[role]} models`}
                  options={lists?.[role].options ?? null}
                  current={inUse.current}
                  busy={busy}
                  price={(usd) => price(role, usd)}
                  onChoose={(id) => void choose(role, id)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {error ? (
        <p data-testid="video-model-error" role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Usable models first, cheapest first; a model with no list price after those with one. */
function inOrder(options: ModelEntry[]): ModelEntry[] {
  const rank = (o: ModelEntry) => (o.problem === null ? 0 : 1);
  const usd = (o: ModelEntry) => o.usd ?? Number.POSITIVE_INFINITY;
  return [...options].sort((a, b) => rank(a) - rank(b) || usd(a) - usd(b) || a.id.localeCompare(b.id));
}

type OptionsProps = {
  id: string;
  label: string;
  /** Null while the list is being read. */
  options: ModelEntry[] | null;
  current: string | null;
  busy: boolean;
  price: (usd: number | null) => string;
  onChoose: (id: string) => void;
};

function Options({ id, label, options, current, busy, price, onChoose }: OptionsProps) {
  if (options === null) {
    return (
      <p id={id} role="status" className="text-muted-foreground">
        Reading the list of models…
      </p>
    );
  }
  if (options.length === 0) {
    return (
      <p id={id} className="text-muted-foreground">
        The list of models could not be loaded from OpenRouter. The model in use keeps working; try again in a minute.
      </p>
    );
  }
  return (
    <ul id={id} aria-label={label} className="flex max-h-80 flex-col gap-1 overflow-y-auto">
      {inOrder(options).map((option) => {
        const usable = option.problem === null;
        const inUse = option.id === current;
        return (
          <li key={option.id}>
            <button
              type="button"
              data-testid="video-model-option"
              data-model-id={option.id}
              data-usable={usable}
              disabled={!usable || busy}
              aria-current={inUse ? "true" : undefined}
              onClick={() => onChoose(option.id)}
              className={cn(
                "flex w-full flex-col gap-0.5 rounded-md border border-transparent px-3 py-2 text-left outline-none",
                "focus-visible:ring-2 focus-visible:ring-ring enabled:hover:bg-accent",
                inUse && "border-foreground bg-accent",
                !usable && "text-muted-foreground",
              )}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">{option.name}</span>
                <span className="tabular-nums">{price(option.usd)}</span>
              </span>
              <span className="font-mono text-xs break-all text-muted-foreground">{option.id}</span>
              {usable ? null : <span className="text-xs text-destructive">Cannot be used: {option.problem}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
