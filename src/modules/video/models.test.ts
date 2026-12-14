import { describe, expect, it } from "vitest";
import { createClip } from "./engine";
import { modelInUse, videoStatus } from "./models";
import { testKit } from "./test-kit";
import type { ModelEntry } from "./types";

const IDEA = { idea: "a red fox in snow", aspectRatio: "9:16", preset: "push-in" } as const;
const image = (over: Partial<ModelEntry> = {}): ModelEntry => ({
  id: "test/image",
  name: "Test Image",
  usd: 0.04,
  problem: null,
  ...over,
});
const video = (over: Partial<ModelEntry> = {}): ModelEntry => ({
  id: "test/video",
  name: "Test Video",
  usd: 0.5,
  problem: null,
  ...over,
});

describe("videoStatus", () => {
  it("is ready with both models set and suitable, and gives their list prices as estimates", async () => {
    const { deps } = testKit();
    expect(await videoStatus(deps)).toEqual({
      ready: true,
      problems: [],
      models: { text: "test/text", image: "test/image", video: "test/video" },
      clip: { seconds: 5, resolution: "720p" },
      estimates: { still: 0.04, clip: 0.5 },
      spend: { last24h: 0, cap: 5 },
    });
  });

  it("is not ready when a model is not set, with one sentence for each reason", async () => {
    const { deps } = testKit({}, { defaults: { image: null, video: null } });
    const status = await videoStatus(deps);

    expect(status.ready).toBe(false);
    expect(status.models).toMatchObject({ image: null, video: null });
    expect(status.problems).toHaveLength(2);
    expect(status.problems[0]).toContain("IMAGE_MODEL");
    expect(status.problems[1]).toContain("VIDEO_MODEL");
  });

  it("is not ready when a model cannot do the job, and says why", async () => {
    const problem = "test/video takes no first-frame image, so it cannot animate a still.";
    const { deps } = testKit({ catalog: { image: [image()], video: [video({ problem })] } });

    expect(await videoStatus(deps)).toMatchObject({ ready: false, problems: [problem] });
  });

  it("is not ready when the provider does not list the model", async () => {
    const { deps } = testKit({ catalog: { image: [], video: [video()] } });
    const status = await videoStatus(deps);

    expect(status.ready).toBe(false);
    expect(status.problems).toEqual(["test/image is not in the provider's list of image models."]);
  });

  it("answers 503 to a new clip while it is not ready, and makes nothing", async () => {
    const kit = testKit({}, { defaults: { image: "test/image", video: null } });
    const outcome = await createClip(kit.deps, IDEA);

    expect(outcome).toMatchObject({ ok: false, refusal: { status: 503, code: "not_ready" } });
    expect(outcome.ok ? "" : outcome.refusal.error).toContain("VIDEO_MODEL");
    expect(kit.clips.size).toBe(0);
    expect(kit.calls.wake).toBe(0);
  });

  it("keeps working with the models in use when the lists cannot be loaded, with no estimates", async () => {
    const kit = testKit({ catalog: { image: "unreadable", video: "unreadable" } });

    expect(await videoStatus(kit.deps)).toMatchObject({
      ready: true,
      models: { image: "test/image", video: "test/video" },
      estimates: { still: null, clip: null },
    });
    expect((await createClip(kit.deps, IDEA)).ok).toBe(true);
  });
});

describe("modelInUse", () => {
  const catalog = {
    image: [image(), image({ id: "test/image-pro", usd: 0.08 })],
    video: [video(), video({ id: "test/video-pro", usd: 1 })],
  };

  it("is the default until a model is chosen", async () => {
    const { deps } = testKit({ catalog });
    expect(await modelInUse(deps, "video")).toMatchObject({ id: "test/video", saved: false, problem: null });
  });

  it("is the saved choice, with its own price", async () => {
    const kit = testKit({ catalog });
    await kit.deps.choices.set("video", "test/video-pro");

    expect(await modelInUse(kit.deps, "video")).toMatchObject({ id: "test/video-pro", saved: true });
    expect((await videoStatus(kit.deps)).estimates.clip).toBe(1);
  });

  it("falls back to the default when the saved choice no longer passes the checks", async () => {
    const kit = testKit({ catalog });
    await kit.deps.choices.set("image", "test/withdrawn");

    expect(await modelInUse(kit.deps, "image")).toMatchObject({ id: "test/image", saved: false, problem: null });
  });

  it("makes a saved choice enough when no default is set", async () => {
    const kit = testKit({ catalog }, { defaults: { image: null, video: null } });
    await kit.deps.choices.set("image", "test/image-pro");
    await kit.deps.choices.set("video", "test/video-pro");

    expect(await videoStatus(kit.deps)).toMatchObject({
      ready: true,
      models: { image: "test/image-pro", video: "test/video-pro" },
    });
  });
});
