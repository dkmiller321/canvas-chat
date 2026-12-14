import { describe, expect, it } from "vitest";
import {
  buildVideoRequest,
  LOST_ON_RESTART,
  nextVideoAction,
  RESTART_GRACE_MS,
  VIDEO_TIMEOUT_MS,
  type AttemptSnapshot,
  type AttemptStatus,
} from "./policy";

const NOW = new Date("2026-01-01T12:00:00Z");
const attempt = (
  attemptNo: number,
  status: AttemptStatus,
  ageMs = 1_000,
  providerJobId: string | null = `job-${attemptNo}`,
): AttemptSnapshot => ({ attemptNo, status, providerJobId, startedAt: new Date(NOW.getTime() - ageMs) });

describe("nextVideoAction", () => {
  it("starts the first attempt of an approved clip", () => {
    expect(nextVideoAction([], NOW)).toEqual({ kind: "start", attemptNo: 1 });
  });

  it("polls an attempt that is in progress", () => {
    expect(nextVideoAction([attempt(1, "in_progress")], NOW)).toEqual({ kind: "poll", attemptNo: 1, jobId: "job-1" });
  });

  it("gives an attempt ten minutes, and no longer", () => {
    expect(nextVideoAction([attempt(1, "in_progress", VIDEO_TIMEOUT_MS)], NOW).kind).toBe("poll");
    expect(nextVideoAction([attempt(1, "in_progress", VIDEO_TIMEOUT_MS + 1)], NOW)).toEqual({
      kind: "expire",
      attemptNo: 1,
      error: "timed out after 10 minutes",
    });
  });

  it("retries once after a failed attempt", () => {
    expect(nextVideoAction([attempt(1, "failed")], NOW)).toEqual({ kind: "start", attemptNo: 2 });
  });

  it("gives up after the second failed attempt", () => {
    expect(nextVideoAction([attempt(1, "failed"), attempt(2, "failed")], NOW)).toEqual({ kind: "give_up" });
  });

  it("reads the latest attempt whatever order the rows come in", () => {
    expect(nextVideoAction([attempt(2, "in_progress"), attempt(1, "failed")], NOW)).toEqual({
      kind: "poll",
      attemptNo: 2,
      jobId: "job-2",
    });
  });

  it("waits while an attempt is being submitted", () => {
    expect(nextVideoAction([attempt(1, "starting", RESTART_GRACE_MS, null)], NOW)).toEqual({ kind: "wait" });
  });

  it("fails an attempt left starting with no job id after a restart, so that it is retried", () => {
    const lost = attempt(1, "starting", RESTART_GRACE_MS + 1, null);
    expect(nextVideoAction([lost], NOW)).toEqual({ kind: "expire", attemptNo: 1, error: LOST_ON_RESTART });
    expect(nextVideoAction([{ ...lost, status: "failed" }], NOW)).toEqual({ kind: "start", attemptNo: 2 });
  });

  it("fails an attempt in progress that has no job to ask about", () => {
    expect(nextVideoAction([attempt(1, "in_progress", 1_000, null)], NOW).kind).toBe("expire");
  });

  it("does nothing once an attempt has completed", () => {
    expect(nextVideoAction([attempt(1, "completed")], NOW)).toEqual({ kind: "wait" });
  });
});

describe("buildVideoRequest", () => {
  it("records what is sent: the clip's own model, its motion prompt, length, resolution and shape", () => {
    expect(
      buildVideoRequest({
        model: "provider/video",
        motionPrompt: "Slow orbit around the subject. Snow falls.",
        seconds: 5,
        resolution: "720p",
        aspectRatio: "16:9",
      }),
    ).toEqual({
      model: "provider/video",
      prompt: "Slow orbit around the subject. Snow falls.",
      duration: 5,
      resolution: "720p",
      aspect_ratio: "16:9",
      frame_type: "first_frame",
    });
  });
});
