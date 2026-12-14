"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RunDto, RunListItem } from "@/modules/evals/runs";
import type { SuiteOutline } from "@/modules/evals/suite";
import { errorOf, getJson, postJson } from "./api";
import { RunForm, type RunRequest } from "./run-form";
import { RunHistory } from "./run-history";
import { RunView } from "./run-view";

type Props = { suite: SuiteOutline; defaultModel: string; allowedModels: string[] };

/** How often a running run is read again. */
const POLL_MS = 700;

/**
 * The Evals page: set up a run, watch it, read the result, reopen older ones.
 * A run lives on the server, so everything shown here is read from it; leaving
 * the page and coming back finds a run where it has got to (M9).
 */
export function Evals({ suite, defaultModel, allowedModels }: Props) {
  const [history, setHistory] = useState<RunListItem[]>([]);
  const [run, setRun] = useState<RunDto | null>(null);
  /** Counts requests for the shown run, so a slow answer never replaces a newer one. */
  const requested = useRef(0);

  const loadHistory = useCallback(async () => {
    const list = (await getJson<RunListItem[]>("/api/evals/runs")) ?? [];
    setHistory(list);
    return list;
  }, []);

  const showRun = useCallback(async (id: string | undefined) => {
    const ticket = ++requested.current;
    const loaded = id ? await getJson<RunDto>(`/api/evals/runs/${id}`) : null;
    if (ticket === requested.current) setRun(loaded);
  }, []);

  // On opening the page: the newest run, which is the active one if there is one.
  useEffect(() => {
    void loadHistory().then((list) => showRun(list[0]?.id));
  }, [loadHistory, showRun]);

  const runningId = run?.status === "running" ? run.id : null;
  useEffect(() => {
    if (!runningId) return;
    const timer = setInterval(() => void showRun(runningId), POLL_MS);
    return () => clearInterval(timer);
  }, [runningId, showRun]);

  // The list shows each run's status, so it is read again when the shown run starts or ends.
  const shown = run ? `${run.id}:${run.status}` : null;
  useEffect(() => {
    if (shown) void loadHistory();
  }, [shown, loadHistory]);

  // While an older run is open, the list is what notices that the active run has ended.
  const activeElsewhere = runningId === null && history.some((r) => r.status === "running");
  useEffect(() => {
    if (!activeElsewhere) return;
    const timer = setInterval(() => void loadHistory(), POLL_MS);
    return () => clearInterval(timer);
  }, [activeElsewhere, loadHistory]);

  async function start(request: RunRequest): Promise<string | null> {
    const res = await postJson("/api/evals/runs", request);
    if (!res.ok) return errorOf(res, "The run could not be started.");
    await showRun(((await res.json()) as { id: string }).id);
    return null;
  }

  /** Open a past run. The table on screen goes first, so one run's results never sit under another's name. */
  function open(id: string) {
    if (id !== run?.id) setRun(null);
    void showRun(id);
  }

  async function cancel(id: string) {
    await postJson(`/api/evals/runs/${id}/cancel`, {});
    await showRun(id);
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this run and its results?")) return;
    await fetch(`/api/evals/runs/${id}`, { method: "DELETE" });
    const list = await loadHistory();
    if (run?.id === id) await showRun(list[0]?.id);
  }

  return (
    <>
      <RunForm
        suite={suite}
        defaultModel={defaultModel}
        allowedModels={allowedModels}
        busy={history.some((r) => r.status === "running") || runningId !== null}
        onStart={start}
      />
      {run && <RunView key={run.id} run={run} suite={suite} onCancel={() => cancel(run.id)} />}
      {history.length > 0 && <RunHistory runs={history} shownId={run?.id} onOpen={open} onDelete={remove} />}
    </>
  );
}
