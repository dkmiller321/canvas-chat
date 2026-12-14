import { beforeEach, describe, expect, it } from "vitest";
import { sniffPictureType } from "../picture";
import { readRewrite } from "../rewrite";
import { fixture } from "./fixtures";
import { createMockProviders, mockSubmissions, resetMockState, triggers } from "./providers";

/** The scripts of docs/E2E_TESTS.md §7.4, as far as they can be checked without waiting on their timers. */

const signal = new AbortController().signal;
const mock = createMockProviders(5);
const request = {
  model: "mock/video",
  prompt: "p",
  duration: 5,
  resolution: "720p",
  aspect_ratio: "9:16",
  frame_type: "first_frame",
} as const;
const still = { bytes: fixture("still-a.png"), mimeType: "image/png" } as const;

beforeEach(resetMockState);

describe("triggers", () => {
  it("are bracketed words anywhere in the idea, in any case", () => {
    expect(triggers("a kite [Flaky-Video] at dusk")).toMatchObject({ flakyVideo: true, failVideo: false });
    expect(triggers("a slow video of a still")).toEqual({
      flakyRewrite: false,
      slowStill: false,
      failStill: false,
      slowVideo: false,
      failVideo: false,
      flakyVideo: false,
    });
  });
});

describe("the mock text model", () => {
  const rewrite = (id: string, idea: string, hasPicture = false) =>
    mock.text.rewrite({ clip: { id, idea }, model: "mock/alpha", preset: "push-in", hasPicture, signal });

  it("writes prompts that carry the idea, for one tenth of a cent (S37)", async () => {
    const reply = await rewrite("c1", "a red fox in snow");
    expect(reply.costUsd).toBe(0.001);
    expect(readRewrite(reply.text)).toEqual({
      imagePrompt: "MOCK IMAGE PROMPT: a red fox in snow",
      motion: "MOCK MOTION: a red fox in snow",
    });
  });

  it("says so when the clip has a picture (S46)", async () => {
    const reply = await rewrite("c1", "a red fox in snow", true);
    expect(readRewrite(reply.text)).toMatchObject({ imagePrompt: "MOCK IMAGE PROMPT WITH PICTURE: a red fox in snow" });
  });

  it("is unreadable once for [flaky-rewrite], for each clip (S38)", async () => {
    expect((await rewrite("c1", "a kite [flaky-rewrite]")).text).toBe("not json");
    expect(readRewrite((await rewrite("c1", "a kite [flaky-rewrite]")).text)).toHaveProperty("imagePrompt");
    expect((await rewrite("c2", "a kite [flaky-rewrite]")).text).toBe("not json");
  });
});

describe("the mock image model", () => {
  const make = (version: number, model = "mock/image", reference: typeof still | null = null) =>
    mock.image.generateStill({
      clip: { id: "c1", idea: "a red fox in snow" },
      model,
      imagePrompt: "p",
      aspectRatio: "9:16",
      version,
      reference,
      signal,
    });

  it("gives two different stills in turn, at the model's price (S39)", async () => {
    const [first, second, third] = [await make(1), await make(2), await make(3)];
    expect(sniffPictureType(first.bytes)).toBe("image/png");
    expect(first.bytes.equals(second.bytes)).toBe(false);
    expect(first.bytes.equals(third.bytes)).toBe(true);
    expect(first.costUsd).toBe(0.04);
    expect((await make(1, "mock/image-pro")).costUsd).toBe(0.08);
  }, 10_000);

  it("swaps the two stills when a picture comes with the request (S46)", async () => {
    expect((await make(1, "mock/image", still)).bytes.equals((await make(2)).bytes)).toBe(true);
  });

  it("fails for [fail-still] (S41)", async () => {
    const call = mock.image.generateStill({
      clip: { id: "c1", idea: "a kite [fail-still]" },
      model: "mock/image",
      imagePrompt: "p",
      aspectRatio: "9:16",
      version: 1,
      reference: null,
      signal,
    });
    await expect(call).rejects.toThrow("mock: image failure");
  });
});

describe("the mock video model", () => {
  it("counts the jobs it receives for each clip, until the next reset", async () => {
    const clip = { id: "c1", idea: "a red fox in snow" };
    await mock.video.startVideo({ clip, attemptNo: 1, request, still, signal });
    await mock.video.startVideo({ clip, attemptNo: 2, request, still, signal });
    await mock.video.startVideo({ clip: { ...clip, id: "c2" }, attemptNo: 1, request, still, signal });

    expect(mockSubmissions("c1")).toBe(2);
    expect(mockSubmissions("c2")).toBe(1);
    resetMockState();
    expect(mockSubmissions("c1")).toBe(0);
  });

  it("is in progress at first, and does not know a job it never received (S42)", async () => {
    const clip = { id: "c1", idea: "a red fox in snow" };
    const { jobId } = await mock.video.startVideo({ clip, attemptNo: 1, request, still, signal });

    expect(await mock.video.checkVideo({ clip, jobId, signal })).toEqual({ status: "in_progress" });
    expect(await mock.video.checkVideo({ clip, jobId: "mock-job-unknown", signal })).toMatchObject({
      status: "failed",
    });
    expect((await mock.video.downloadVideo({ clip, jobId, signal })).subarray(4, 8).toString()).toBe("ftyp");
  });
});

describe("the mock model lists", () => {
  it("list three image models, one of them without the shapes", async () => {
    const list = await mock.catalog.listModels("image");
    expect(list.map((m) => [m.id, m.usd, m.problem === null])).toEqual([
      ["mock/image", 0.04, true],
      ["mock/image-pro", 0.08, true],
      ["mock/image-square", 0.04, false],
    ]);
    expect(list[2]?.problem).toContain("aspect ratio");
  });

  it("list three video models priced for one clip, one of them without a first frame", async () => {
    const list = await mock.catalog.listModels("video");
    expect(list.map((m) => [m.id, m.usd, m.problem === null])).toEqual([
      ["mock/video", 0.5, true],
      ["mock/video-pro", 1, true],
      ["mock/video-text", 0.5, false],
    ]);
    expect(list[2]?.problem).toContain("first-frame");
    expect(await mock.catalog.describeModel("video", "mock/missing")).toBeNull();
  });
});
