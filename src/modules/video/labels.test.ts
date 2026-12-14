import { describe, expect, it } from "vitest";
import {
  aspectCss,
  failureHeading,
  frameCss,
  isPending,
  moveLabel,
  shapeLabel,
  showUsd,
  STATUS_LABEL,
  statusSentence,
} from "./labels";
import { ASPECT_RATIOS, PRESETS } from "./presets";
import type { ClipStatus } from "./store";

const clip = (status: ClipStatus, over: Partial<Parameters<typeof statusSentence>[0]> = {}) => ({
  status,
  imagePrompt: "a prompt",
  stillVersion: 1,
  attempts: [],
  ...over,
});

describe("statusSentence", () => {
  it("says which part of the first still is being made", () => {
    expect(statusSentence(clip("still_pending", { imagePrompt: null, stillVersion: 0 }))).toBe("Writing the prompts.");
    expect(statusSentence(clip("still_pending", { stillVersion: 0 }))).toBe("Making the still.");
  });

  it("says another still is being made once the clip has had one", () => {
    expect(statusSentence(clip("still_pending", { stillVersion: 2 }))).toBe("Making another still.");
  });

  it("tells a video that has not started from one that is running or on its second attempt", () => {
    const waiting = statusSentence(clip("video_pending"));
    const running = statusSentence(clip("video_pending", { attempts: [{ status: "in_progress" }] }));
    const again = statusSentence(
      clip("video_pending", { attempts: [{ status: "failed" }, { status: "in_progress" }] }),
    );
    expect(waiting).toMatch(/two are made at a time/i);
    expect(running).toMatch(/carries on if you leave/);
    expect(again).toMatch(/first attempt failed/i);
    expect(new Set([waiting, running, again]).size).toBe(3);
  });

  it("has a sentence for every state", () => {
    for (const status of Object.keys(STATUS_LABEL) as ClipStatus[]) {
      expect(statusSentence(clip(status))).toMatch(/\.$/);
    }
  });
});

describe("failureHeading", () => {
  it("names the step that failed", () => {
    expect(failureHeading("prompts")).toMatch(/prompts/);
    expect(failureHeading("still")).toMatch(/still/);
    expect(failureHeading("video")).toMatch(/video/);
  });

  it("still says something when the step is not known", () => {
    expect(failureHeading(null)).toBe("The clip failed.");
  });
});

describe("isPending", () => {
  it("is true only while a step is running", () => {
    expect(isPending("still_pending")).toBe(true);
    expect(isPending("video_pending")).toBe(true);
    expect(isPending("still_ready")).toBe(false);
    expect(isPending("video_ready")).toBe(false);
    expect(isPending("failed")).toBe(false);
  });
});

describe("the words for a clip's shape and camera move", () => {
  it("has a label for every shape and every move", () => {
    for (const ratio of ASPECT_RATIOS) expect(shapeLabel(ratio)).not.toBe(ratio);
    for (const preset of PRESETS) expect(moveLabel(preset.value)).toBe(preset.label);
  });
});

describe("the frame a clip is shown in", () => {
  it("writes a shape as a CSS aspect ratio", () => {
    expect(aspectCss("9:16")).toBe("9 / 16");
    expect(aspectCss("16:9")).toBe("16 / 9");
  });

  it("keeps the shape and is limited by the window's height, not only by the column", () => {
    expect(frameCss("9:16")).toEqual({ aspectRatio: "9 / 16", width: "min(100%, calc(70vh * 9 / 16))" });
    expect(frameCss("16:9")).toEqual({ aspectRatio: "16 / 9", width: "min(100%, calc(70vh * 16 / 9))" });
    expect(frameCss("1:1").width).toBe("min(100%, calc(70vh * 1 / 1))");
  });
});

describe("showUsd", () => {
  it("shows dollars with two decimals", () => {
    expect(showUsd(0.5)).toBe("$0.50");
    expect(showUsd(0)).toBe("$0.00");
    expect(showUsd(0.005)).toBe("$0.01");
  });

  it("does not show a small real cost as nothing", () => {
    expect(showUsd(0.001)).toBe("under $0.01");
    expect(showUsd(0.0049)).toBe("under $0.01");
  });
});
