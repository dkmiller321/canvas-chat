import type { VideoDeps } from "./deps";
import { advance, type WorkerState } from "./engine";

/**
 * The video worker: a loop inside the server process that reads the waiting clips from
 * the database and moves each one a step on (PRD "Cost and limits"). There is no queue
 * and no other service. It runs only while a clip is waiting, and whatever it holds in
 * memory can be lost: a restart picks every clip up again from its rows (V9, V13).
 */

type Worker = {
  deps: VideoDeps;
  state: WorkerState;
  controller: AbortController;
  timer: ReturnType<typeof setInterval> | null;
  /** The pass in flight, if any. Passes never overlap. */
  pass: Promise<void> | null;
  /** Set by a wake-up, so a pass that found nothing just before it does not put the loop to sleep. */
  woken: boolean;
};

// On globalThis so that Next's separately bundled routes and the startup hook share one loop.
const holder = globalThis as typeof globalThis & { __videoWorker?: Worker };

async function pass(worker: Worker) {
  worker.woken = false;
  const waiting = await advance(worker.deps, worker.state);
  if (waiting === 0 && worker.state.running.size === 0 && !worker.woken && worker.timer) {
    clearInterval(worker.timer);
    worker.timer = null;
  }
}

function tick(worker: Worker) {
  if (worker.pass) return;
  worker.pass = pass(worker)
    // One bad pass (the database being away, say) must not stop the loop.
    .catch((error: unknown) => console.error("[video] the worker's pass failed:", error))
    .finally(() => {
      worker.pass = null;
    });
}

/** Starts the loop if it is asleep. Called when a clip starts waiting, and when the server starts. */
export function wakeWorker(deps: VideoDeps, intervalMs: number) {
  const controller = new AbortController();
  const worker = (holder.__videoWorker ??= {
    deps,
    state: { running: new Map(), signal: controller.signal },
    controller,
    timer: null,
    pass: null,
    woken: false,
  });
  worker.woken = true;
  if (worker.timer) return;
  worker.timer = setInterval(() => tick(worker), intervalMs);
  tick(worker);
}

/**
 * Stops the loop and the steps it is running, and waits until they have let go. Their
 * unfinished work is discarded, as it is when the server stops. Test-only.
 */
export async function stopWorker() {
  const worker = holder.__videoWorker;
  if (!worker) return;
  holder.__videoWorker = undefined;
  if (worker.timer) clearInterval(worker.timer);
  worker.controller.abort();
  await worker.pass;
  await Promise.all(worker.state.running.values());
}
