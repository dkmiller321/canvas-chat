import { getEvalModel } from "@/lib/llm/provider";
import { runAttempt } from "./attempt";
import type { EvalCase, EvalGroup } from "./case";
import type { RunPlan } from "./plan";
import { createRun, finishRun, insertResults, type NewResult, type RunStatus } from "./runs";
import { SUITE_VERSION } from "./suite";

/**
 * The one run that may be active (M9). It lives in this server process: there is
 * no queue and no worker. The slot is on globalThis so a dev hot reload keeps it.
 */

/** Model calls in flight at once (PRD "Cost and limits"). */
const IN_FLIGHT = 4;

type Active = { id: string; cancel: AbortController; finished: Promise<void> };
const slot = globalThis as unknown as { evalRun?: Active };

type Planned = { model: string; group: EvalGroup; index: number; case: EvalCase; attemptNo: number };

/** Attempt by attempt, case by case, model by model: every model makes progress from the start. */
function plannedAttempts(plan: RunPlan): Planned[] {
  const cases = plan.groups.flatMap((group) => group.cases.map((c, index) => ({ group, index, case: c })));
  return Array.from({ length: plan.attemptsPerCase }, (_, i) =>
    cases.flatMap((c) => plan.models.map((m) => ({ ...c, model: m.id, attemptNo: i + 1 }))),
  ).flat();
}

const stored = (a: Planned) => ({ model: a.model, caseId: a.case.id, attemptNo: a.attemptNo });

const prevented = (a: Planned, reason: string): NewResult => ({
  ...stored(a),
  outcome: "not_run",
  failedCheck: null,
  reason,
  firstTry: null,
  durationMs: 0,
  inputTokens: 0,
  outputTokens: 0,
  cost: 0,
  transcript: [],
});

/**
 * Work through the attempts, a few at a time, storing each result as it lands.
 * No attempt starts after a cancel, or once the recorded cost has reached the
 * cap (M8); attempts already in flight then finish (cap) or are aborted (cancel).
 */
async function execute(id: string, attempts: Planned[], costCap: number, cancel: AbortSignal): Promise<RunStatus> {
  const queue = [...attempts];
  const skipped: Planned[] = [];
  // A bug in one attempt must not leave the others making paid calls.
  const halt = new AbortController();
  const stop = AbortSignal.any([cancel, halt.signal]);
  let spent = 0;

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (stop.aborted || spent >= costCap) {
        skipped.push(next);
        continue;
      }
      const target = { group: next.group.id, index: next.index, reference: next.case.reference };
      const result = await runAttempt(getEvalModel(next.model, target), next.group, next.case, stop).catch(
        (error: unknown) => {
          halt.abort();
          throw error;
        },
      );
      spent += result.cost;
      await insertResults(id, [{ ...stored(next), ...result }]);
    }
  };
  const workers = await Promise.allSettled(Array.from({ length: IN_FLIGHT }, worker));
  const fault = workers.find((w) => w.status === "rejected");
  if (fault) throw fault.reason;

  const status = cancel.aborted ? "cancelled" : skipped.length > 0 ? "capped" : "done";
  const reason = status === "cancelled" ? "The run was cancelled." : "The spending cap was reached.";
  await insertResults(
    id,
    skipped.map((a) => prevented(a, reason)),
  );
  return status;
}

/** Start a run and return its id, or null while another run is active. */
export async function startRun(plan: RunPlan, costCap: number): Promise<string | null> {
  if (slot.evalRun) return null;
  const id = crypto.randomUUID();
  const cancel = new AbortController();
  const attempts = plannedAttempts(plan);
  const created = createRun({
    id,
    suiteVersion: SUITE_VERSION,
    models: plan.models.map((m) => m.id),
    groups: plan.groups.map((g) => g.id),
    attemptsPerCase: plan.attemptsPerCase,
    costCap,
    total: attempts.length,
  });
  const finished = created
    .then(() => execute(id, attempts, costCap, cancel.signal))
    // The run's one error handler: nothing awaits a background run, so a fault ends here.
    .catch((error: unknown): RunStatus => {
      console.error(`eval run ${id} failed:`, error);
      return "interrupted";
    })
    .then((status) => {
      // Free the slot before the status is visible, so a client that sees the run end can start the next.
      slot.evalRun = undefined;
      return finishRun(id, status);
    })
    .catch((error: unknown) => console.error(`eval run ${id} could not be closed:`, error));
  // Taken before the first await, so two requests cannot both start a run.
  slot.evalRun = { id, cancel, finished };
  await created;
  return id;
}

/** Cancel the run if it is the active one, and wait until it has stopped and its results are stored. */
export async function cancelRun(id?: string) {
  const active = slot.evalRun;
  if (!active || (id !== undefined && active.id !== id)) return;
  active.cancel.abort();
  await active.finished;
}
