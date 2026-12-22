import type { Board } from "../types";

/**
 * The page's reads of this module's own API. Each answers the board; `"gone"` when the
 * server no longer tracks the project; or null when the server gave no board: it did not
 * answer, it answered with an error, or what came back is not the board (a connection
 * dropped after the headers, a proxy's own page).
 *
 * None of them throws or waits for ever. The page's timer and its Refresh button each
 * wait for one of these, and one that never came back stopped the timer for good and left
 * the button disabled.
 */
export type BoardAnswer = Board | "gone" | null;

/** The strip's question is answered from memory. A hung one is given up, so the next can be asked. */
export const LIVE_WAIT_MS = 8_000;
/** A read of GitHub takes as long as GitHub does. This ends only a connection that hangs for good. */
export const READ_WAIT_MS = 120_000;

async function boardOf(path: string, init: RequestInit, waitMs: number): Promise<BoardAnswer> {
  try {
    const res = await fetch(path, { ...init, signal: AbortSignal.timeout(waitMs) });
    if (res.status === 404) return "gone";
    return res.ok ? ((await res.json()) as Board) : null;
  } catch {
    return null;
  }
}

const address = (projectId: string, part: string) => `/api/workflow/projects/${projectId}/${part}`;

/** The board from whatever the server keeps of GitHub's facts. The strip asks this, and it never calls GitHub. */
export const getLive = (projectId: string) => boardOf(address(projectId, "live"), { cache: "no-store" }, LIVE_WAIT_MS);

/** The board, with GitHub read when what is kept is over a minute old. */
export const getBoard = (projectId: string) =>
  boardOf(address(projectId, "board"), { cache: "no-store" }, READ_WAIT_MS);

/** Has the server read GitHub's facts again, whatever is kept. */
export const refreshBoard = (projectId: string) =>
  boardOf(address(projectId, "refresh"), { method: "POST" }, READ_WAIT_MS);
