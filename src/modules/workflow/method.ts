/** The eight-stage build method the tracker follows (PRD Addendum F, "The method"). */

export const STAGE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type StageNo = (typeof STAGE_NUMBERS)[number];

export const STAGE_NAME: Record<StageNo, string> = {
  1: "Specify",
  2: "Prepare",
  3: "Define done",
  4: "Build",
  5: "Verify",
  6: "Review",
  7: "Close loop",
  8: "Maintain",
};

export const isStageNo = (n: unknown): n is StageNo => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 8;

/**
 * What a stage of a feature can be. `reported` is the tracked repository's word and
 * nothing more; the last three are GitHub's, or the owner's own list of misses.
 */
export const STAGE_STATES = ["not_started", "reported", "waiting", "failed", "verified"] as const;
export type StageState = (typeof STAGE_STATES)[number];

/** A state in words, as the page shows it beside its mark (docs/E2E_TESTS.md §9.3). */
export const STATE_WORDS: Record<StageState, string> = {
  not_started: "Not started",
  reported: "Reported",
  waiting: "Waiting on you",
  failed: "Failed",
  verified: "Verified",
};
