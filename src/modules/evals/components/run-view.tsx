"use client";

import { Check, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { compareLine, formatCap, formatCost, formatSeconds, ranOf, totalsOf } from "@/modules/evals/compare";
import type { RunDto } from "@/modules/evals/runs";
import type { SuiteOutline } from "@/modules/evals/suite";
import type { GroupSummary } from "@/modules/evals/summary";
import type { AppSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { getJson } from "./api";
import { Attempts } from "./attempts";

type Props = { run: RunDto; suite: SuiteOutline; onCancel: () => void };

const STATUS: Record<RunDto["status"], string> = {
  running: "Running",
  done: "Done",
  cancelled: "Cancelled",
  capped: "Stopped at the spending cap",
  interrupted: "Interrupted: the server restarted during this run",
};

export const formatRunDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** One run: its status and progress, the comparison table (M10), and the attempts behind a cell. */
export function RunView({ run, suite, onCancel }: Props) {
  const [cell, setCell] = useState<{ model: string; group: string } | null>(null);
  const [first, ...others] = run.summary;
  const groupName = (id: string) => suite.groups.find((g) => g.id === id)?.name ?? id;
  const requests = useMemo(
    () => new Map(suite.groups.flatMap((g) => g.cases.map((c) => [c.id as string, c.request]))),
    [suite],
  );
  const perModel = run.progress.total / run.models.length;

  return (
    <section aria-labelledby="eval-run-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="eval-run-heading" className="text-base font-semibold">
          Run of {formatRunDate(run.createdAt)}
        </h2>
        <span
          data-testid="eval-status"
          data-status={run.status}
          role="status"
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-medium",
            run.status === "running" && "border-primary/40 text-primary",
            run.status === "interrupted" && "border-destructive/40 text-destructive",
          )}
        >
          {STATUS[run.status]}
        </span>
        {run.status === "running" && (
          <Button data-testid="eval-cancel" variant="outline" size="sm" onClick={onCancel}>
            <Square /> Cancel
          </Button>
        )}
        <p className="ml-auto text-xs text-muted-foreground">
          Suite version {run.suiteVersion} · {run.attemptsPerCase} {run.attemptsPerCase === 1 ? "attempt" : "attempts"}{" "}
          per case · cap {formatCap(run.costCap)}
        </p>
      </div>
      {run.suiteVersion !== suite.version && (
        <p className="text-sm text-muted-foreground">
          This run used version {run.suiteVersion} of the suite. The suite is now version {suite.version}, so these
          results should not be compared with newer runs.
        </p>
      )}

      <ul className="grid grid-cols-[max-content_12rem_1fr] items-center gap-x-4 gap-y-1.5">
        {run.summary.map((s) => {
          const t = totalsOf(s);
          const ran = ranOf(t);
          return (
            <li
              key={s.model}
              data-testid="eval-progress"
              data-model-id={s.model}
              data-done={ran + t.notRun}
              data-total={perModel}
              className="col-span-full grid grid-cols-subgrid items-center text-sm"
            >
              <span className="font-mono text-xs">{s.model}</span>
              {/* Attempts that did not run fill the bar in grey: they are finished, but nothing was tested. */}
              <span
                role="progressbar"
                aria-label={`Progress of ${s.model}`}
                aria-valuemin={0}
                aria-valuemax={perModel}
                aria-valuenow={ran + t.notRun}
                className="flex h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <span className="bg-primary" style={{ width: `${(ran / perModel) * 100}%` }} />
                <span className="bg-muted-foreground/40" style={{ width: `${(t.notRun / perModel) * 100}%` }} />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {ran} of {perModel} attempts ran{t.notRun > 0 && ` · ${t.notRun} not run`}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="overflow-x-auto rounded-md border">
        <table data-testid="eval-results" className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left">
              <th scope="col" className="px-3 py-2 font-medium">
                Task group
              </th>
              {run.models.map((m) => (
                <th key={m} scope="col" className="px-3 py-2 font-mono text-xs font-medium">
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {run.groups.map((group) => (
              <tr key={group} className="border-b">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {groupName(group)}
                </th>
                {run.summary.map((s) => {
                  const g = s.groups.find((x) => x.group === group);
                  return (
                    <td key={s.model} className="p-1">
                      {g && (
                        <ResultCell
                          model={s.model}
                          summary={g}
                          selected={cell?.model === s.model && cell.group === group}
                          onOpen={() => setCell({ model: s.model, group })}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot className="text-muted-foreground">
            <tr className="border-b">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                Median time per attempt
              </th>
              {run.summary.map((s) => (
                <td key={s.model} data-testid="eval-model-time" data-model-id={s.model} className="px-3 py-2">
                  {s.medianMs > 0 ? formatSeconds(s.medianMs) : "–"}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="px-3 py-2 text-left font-normal">
                Cost
              </th>
              {run.summary.map((s) => (
                <td
                  key={s.model}
                  data-testid="eval-model-cost"
                  data-model-id={s.model}
                  data-cost={s.cost}
                  className="px-3 py-2"
                >
                  {formatCost(s.cost)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-col gap-1.5 text-sm">
        {first &&
          others.map((s) => (
            <p key={s.model} data-testid="eval-compare" data-model-id={s.model}>
              <span className="font-mono text-xs">{s.model}</span>:{" "}
              {compareLine(first.model, totalsOf(first), totalsOf(s))}
            </p>
          ))}
        <p className="text-xs text-muted-foreground">
          &ldquo;7 of 9&rdquo; means 7 of the 9 attempts that ran passed. These are small samples: a difference of one
          or two attempts is not a real difference. Select a count to see its attempts.
        </p>
      </div>

      {run.status !== "running" && <Adopt models={run.models} />}

      {cell && (
        <Attempts
          key={`${cell.model}|${cell.group}`}
          runId={run.id}
          runStatus={run.status}
          model={cell.model}
          group={{ id: cell.group, name: groupName(cell.group) }}
          requests={requests}
        />
      )}
    </section>
  );
}

type CellProps = { model: string; summary: GroupSummary; selected: boolean; onOpen: () => void };

function ResultCell({ model, summary: g, selected, onOpen }: CellProps) {
  const ran = ranOf(g);
  const total = ran + g.notRun;
  const share = (n: number) => `${total === 0 ? 0 : (n / total) * 100}%`;
  // M12: for the edit groups, passes that needed a retry are counted apart from those that did not.
  const notes = [
    g.firstTry !== null && g.passed > 0 && `${g.firstTry} first try`,
    g.firstTry !== null && g.passed > g.firstTry && `${g.passed - g.firstTry} after a retry`,
    g.notRun > 0 && `${g.notRun} not run`,
  ].filter(Boolean);

  return (
    <button
      type="button"
      data-testid="eval-cell"
      data-model-id={model}
      data-group-id={g.group}
      data-passed={g.passed}
      data-failed={g.failed}
      data-not-run={g.notRun}
      data-first-try={g.firstTry ?? undefined}
      aria-pressed={selected}
      onClick={onOpen}
      className={cn(
        "flex w-full flex-col gap-1 rounded px-2 py-1.5 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
        selected && "bg-accent",
      )}
    >
      <span className="tabular-nums">
        {ran === 0 ? "–" : `${g.passed} of ${ran}`}
        {notes.length > 0 && <span className="ml-2 text-xs text-muted-foreground">{notes.join(" · ")}</span>}
      </span>
      <span className="flex h-1 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="bg-emerald-600 dark:bg-emerald-500" style={{ width: share(g.passed) }} />
        <span className="bg-destructive" style={{ width: share(g.failed) }} />
      </span>
    </button>
  );
}

type Settings = AppSettings & { allowedModels: string[] };
const ROLES = [
  { key: "defaultModel", testId: "eval-set-default", make: "Make default model", is: "Default model" },
  { key: "taskModel", testId: "eval-set-task", make: "Make task model", is: "Task model" },
] as const;

/** Act on a result (M13): make a tested model the default or the task model, or show how to allow it. */
function Adopt({ models }: { models: string[] }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    void getJson<Settings>("/api/settings").then((s) => {
      if (!stale) setSettings(s);
    });
    return () => {
      stale = true;
    };
  }, []);

  async function adopt(key: (typeof ROLES)[number]["key"], model: string) {
    // Read again before writing, so a change made elsewhere since this page loaded is kept.
    const now = await getJson<Settings>("/api/settings");
    if (!now) return setFailed(true);
    const next = { defaultModel: now.defaultModel, taskModel: now.taskModel, [key]: model };
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    setFailed(!res.ok);
    if (res.ok) setSettings({ ...now, ...next });
  }

  if (!settings) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Use a tested model</h3>
      <ul className="grid grid-cols-[max-content_1fr] items-center gap-x-4 gap-y-2 text-sm">
        {models.map((model) => (
          <li key={model} className="col-span-full grid grid-cols-subgrid items-center">
            <span className="font-mono text-xs">{model}</span>
            {settings.allowedModels.includes(model) ? (
              <span className="flex flex-wrap gap-2">
                {ROLES.map((role) => {
                  const current = settings[role.key] === model;
                  return (
                    <Button
                      key={role.key}
                      data-testid={role.testId}
                      data-model-id={model}
                      variant="outline"
                      size="sm"
                      disabled={current}
                      onClick={() => adopt(role.key, model)}
                    >
                      {current && <Check />}
                      {current ? role.is : role.make}
                    </Button>
                  );
                })}
              </span>
            ) : (
              <span data-testid="eval-env-hint" data-model-id={model} className="text-muted-foreground">
                Not in your model list. To use it, set this in <code className="font-mono text-xs">.env</code> and
                restart:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  ALLOWED_MODELS={[...settings.allowedModels, model].join(",")}
                </code>
              </span>
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Could not save the setting.
        </p>
      )}
    </div>
  );
}
