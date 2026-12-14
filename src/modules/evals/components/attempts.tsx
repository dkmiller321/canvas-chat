"use client";

import { useEffect, useState } from "react";
import { formatCost, formatSeconds } from "@/modules/evals/compare";
import type { ResultDto } from "@/modules/evals/runs";
import { cn } from "@/lib/utils";
import { getJson } from "./api";

type Props = {
  runId: string;
  /** Changes when the run ends, so a list opened during the run is loaded again. */
  runStatus: string;
  model: string;
  group: { id: string; name: string };
  /** The request of each case, by case id and in suite order. A case dropped from the suite since the run is not in it. */
  requests: Map<string, string>;
};

const keyOf = (r: ResultDto) => `${r.caseId}#${r.attemptNo}`;

function outcomeLabel(r: ResultDto): string {
  if (r.outcome === "pass") return r.firstTry === false ? "Passed after a retry" : "Passed";
  return r.outcome === "fail" ? "Failed" : "Not run";
}

const outcomeTone = {
  pass: "text-emerald-700 dark:text-emerald-400",
  fail: "text-destructive",
  not_run: "text-muted-foreground",
} as const;

/** The attempts behind one cell of the table, and the opened attempt (M11). */
export function Attempts({ runId, runStatus, model, group, requests }: Props) {
  const [results, setResults] = useState<ResultDto[] | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    void getJson<ResultDto[]>(`/api/evals/runs/${runId}/results`).then((all) => {
      const order = [...requests.keys()];
      const mine = all?.filter((r) => r.model === model && r.group === group.id) ?? [];
      // Suite order, then attempt number (the server's order within a case).
      if (!stale) setResults(mine.sort((a, b) => order.indexOf(a.caseId) - order.indexOf(b.caseId)));
    });
    return () => {
      stale = true;
    };
  }, [runId, runStatus, model, group.id, requests]);

  const open = results?.find((r) => keyOf(r) === openKey);

  return (
    <section aria-label={`Attempts of ${model} on ${group.name}`} className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">
        <span className="font-mono text-xs">{model}</span> · {group.name}
      </h3>
      {results === null ? (
        <p className="text-sm text-muted-foreground">Loading attempts…</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-muted-foreground">No attempt has finished yet.</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul className="flex flex-col overflow-hidden rounded-md border">
            {results.map((r) => (
              <li key={keyOf(r)} className="border-b last:border-b-0">
                <button
                  type="button"
                  data-testid="eval-attempt"
                  data-outcome={r.outcome}
                  data-first-try={r.firstTry ?? undefined}
                  aria-expanded={keyOf(r) === openKey}
                  onClick={() => setOpenKey(keyOf(r))}
                  className={cn(
                    "flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    keyOf(r) === openKey && "bg-accent",
                  )}
                >
                  <span className="truncate">{requests.get(r.caseId) ?? r.caseId}</span>
                  <span className="flex gap-2 text-xs text-muted-foreground">
                    <span className={outcomeTone[r.outcome]}>{outcomeLabel(r)}</span>
                    {r.failedCheck && <span className="font-mono">{r.failedCheck}</span>}
                    <span className="ml-auto">attempt {r.attemptNo}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <AttemptDetail result={open} request={requests.get(open.caseId)} />
          ) : (
            <p className="text-sm text-muted-foreground">Choose an attempt to see what the model sent.</p>
          )}
        </div>
      )}
    </section>
  );
}

function AttemptDetail({ result: r, request }: { result: ResultDto; request: string | undefined }) {
  return (
    <div data-testid="eval-attempt-detail" className="flex min-w-0 flex-col gap-3 rounded-md border p-4 text-sm">
      <p className={cn("font-medium", outcomeTone[r.outcome])}>{outcomeLabel(r)}</p>
      {r.failedCheck && (
        <p data-testid="eval-failed-check" data-check={r.failedCheck}>
          Failed check: <span className="font-mono text-xs">{r.failedCheck}</span>
        </p>
      )}
      {r.reason && <p className="whitespace-pre-wrap">{r.reason}</p>}

      <div>
        <p className="text-xs font-medium text-muted-foreground">Request</p>
        <p className="whitespace-pre-wrap">{request ?? `${r.caseId} (no longer in the suite)`}</p>
      </div>

      <p className="text-xs text-muted-foreground">
        {formatSeconds(r.durationMs)} · {r.inputTokens.toLocaleString()} tokens in · {r.outputTokens.toLocaleString()}{" "}
        out · {formatCost(r.cost)}
      </p>

      <div data-testid="eval-transcript" className="flex flex-col gap-3">
        <p className="text-xs font-medium text-muted-foreground">What the model sent</p>
        {r.transcript.length === 0 && <p className="text-muted-foreground">No model call was completed.</p>}
        {r.transcript.map((step, i) => (
          <div key={i} className="flex flex-col gap-2 border-l-2 pl-3">
            <p className="text-xs text-muted-foreground">Call {i + 1}</p>
            {step.text && <p className="whitespace-pre-wrap">{step.text}</p>}
            {step.toolCalls.map((call, j) => (
              <div key={j} className="flex flex-col gap-1">
                <p className="font-mono text-xs font-medium">{call.tool}</p>
                <pre className="max-h-72 overflow-auto rounded bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
                  {JSON.stringify(call.input, null, 2)}
                </pre>
                <p className={cn("text-xs", call.error ? "text-destructive" : "text-muted-foreground")}>
                  {call.error
                    ? `The tool refused it: ${call.error}`
                    : "output" in call
                      ? "The tool accepted it."
                      : "The call was not run."}
                </p>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
