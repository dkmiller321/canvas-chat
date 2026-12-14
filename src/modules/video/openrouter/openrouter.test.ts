import { describe, expect, it } from "vitest";
import { png } from "../test-kit";
import { createOpenRouterCatalog, describeVideoModel } from "./catalog";
import { errorMessage, type FetchLike, OpenRouterError, reportedCost } from "./client";
import {
  buildImageRequest,
  checkImageModel,
  createOpenRouterImage,
  imageUnitPrice,
  parseImagePricing,
  parseImageResponse,
} from "./image";
import {
  buildVideoBody,
  checkVideoModel,
  createOpenRouterVideo,
  MIN_POLL_INTERVAL_MS,
  parsePollResponse,
  parseSubmitResponse,
  videoPerSecond,
} from "./video";

/** The documented shapes: OpenRouter's image and video generation guides, read on 2026-12-14. */

const KEY = "sk-or-test-key";
const signal = new AbortController().signal;
const clip = { id: "clip-1", idea: "a red fox in snow" };
const still = { bytes: png("still"), mimeType: "image/png" } as const;
const stillUrl = `data:image/png;base64,${still.bytes.toString("base64")}`;
const request = {
  model: "provider/video",
  prompt: "Slow push-in toward the subject. Snow falls.",
  duration: 5,
  resolution: "720p",
  aspect_ratio: "9:16",
  frame_type: "first_frame",
} as const;

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** A fetch that answers from a table of paths and remembers what it was asked. */
function fakeFetch(routes: Record<string, () => Response>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const path = url.replace("https://openrouter.ai/api/v1", "");
    const route = routes[path];
    return route ? route() : Response.json({ error: { message: `no route for ${path}` } }, { status: 404 });
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("stills", () => {
  it("asks for a still with the model, the prompt and the shape", () => {
    expect(
      buildImageRequest({
        model: "provider/image",
        prompt: "a fox",
        aspectRatio: "16:9",
        resolution: null,
        reference: null,
      }),
    ).toEqual({ model: "provider/image", prompt: "a fox", aspect_ratio: "16:9" });
  });

  it("sends the resolution tier and the reference picture when there are any", () => {
    expect(
      buildImageRequest({
        model: "provider/image",
        prompt: "a fox",
        aspectRatio: "1:1",
        resolution: "1K",
        reference: still,
      }),
    ).toEqual({
      model: "provider/image",
      prompt: "a fox",
      aspect_ratio: "1:1",
      resolution: "1K",
      input_references: [{ type: "image_url", image_url: { url: stillUrl } }],
    });
  });

  it("reads the image, its type from its bytes, and the reported cost", () => {
    const body = {
      data: [{ b64_json: still.bytes.toString("base64"), media_type: "image/webp" }],
      usage: { cost: 0.039 },
    };
    expect(parseImageResponse(body)).toEqual({ bytes: still.bytes, mimeType: "image/png", costUsd: 0.039 });
  });

  it("refuses a reply with no image, or with something that is not a picture", () => {
    expect(() => parseImageResponse({ data: [] })).toThrow("carried no image data");
    expect(() => parseImageResponse({ data: [{ b64_json: Buffer.from("hello").toString("base64") }] })).toThrow(
      "not a PNG, JPEG or WebP",
    );
  });

  it("posts to /images with the key in the Authorization header only", async () => {
    const { fetch, calls } = fakeFetch({
      "/images": () => json({ data: [{ b64_json: still.bytes.toString("base64") }], usage: { cost: 0.04 } }),
    });
    const provider = createOpenRouterImage({ apiKey: KEY, fetch, resolutionFor: async () => "1K" });
    const result = await provider.generateStill({
      clip,
      model: "provider/image",
      imagePrompt: "a fox",
      aspectRatio: "9:16",
      version: 1,
      reference: null,
      signal,
    });

    expect(result.costUsd).toBe(0.04);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: "https://openrouter.ai/api/v1/images",
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: { model: "provider/image", prompt: "a fox", aspect_ratio: "9:16", resolution: "1K" },
    });
    expect(JSON.stringify(calls[0]?.body)).not.toContain(KEY);
  });

  it("fails with the provider's reason, and never with the key", async () => {
    const { fetch } = fakeFetch({
      "/images": () =>
        json(
          {
            error: { message: "Provider returned error", metadata: { raw: '{"error":{"message":"prompt blocked"}}' } },
          },
          400,
        ),
    });
    const provider = createOpenRouterImage({ apiKey: KEY, fetch, resolutionFor: async () => null });
    const failure = await provider
      .generateStill({ clip, model: "m", imagePrompt: "p", aspectRatio: "9:16", version: 1, reference: null, signal })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(OpenRouterError);
    expect((failure as Error).message).toBe("OpenRouter 400: Provider returned error (prompt blocked)");
    expect((failure as Error).message).not.toContain(KEY);
  });
});

describe("the image model check", () => {
  const all = { type: "enum", values: ["1:1", "9:16", "16:9", "4:3"] };
  const refs = { type: "range", min: 0, max: 4 };

  it("accepts a model with all three shapes and a reference image", () => {
    const entry = { id: "provider/image", supported_parameters: { aspect_ratio: all, input_references: refs } };
    expect(checkImageModel(entry)).toEqual({ problem: null, resolution: null });
  });

  it("asks for the 1K tier where the model offers it", () => {
    const entry = {
      id: "provider/image",
      supported_parameters: { aspect_ratio: all, input_references: refs, resolution: { values: ["1K", "2K", "4K"] } },
    };
    expect(checkImageModel(entry).resolution).toBe("1K");
  });

  it("refuses a model that lacks a shape", () => {
    const entry = {
      id: "provider/square",
      supported_parameters: { aspect_ratio: { type: "enum", values: ["1:1"] }, input_references: refs },
    };
    expect(checkImageModel(entry).problem).toBe("provider/square does not offer the aspect ratios 9:16 and 16:9.");
  });

  it("refuses a model that takes no reference image, or has no shape setting", () => {
    expect(checkImageModel({ id: "provider/t2i", supported_parameters: { aspect_ratio: all } }).problem).toContain(
      "does not accept a reference image",
    );
    expect(
      checkImageModel({ id: "provider/plain", supported_parameters: { input_references: refs } }).problem,
    ).toContain("has no aspect ratio setting");
  });

  it("reads the per-image list price, and has none for a model priced another way", () => {
    const perImage = { endpoints: [{ pricing: [{ billable: "output_image", unit: "image", cost_usd: 0.04 }] }] };
    const byTier = {
      endpoints: [
        {
          pricing: [
            { billable: "output_image", unit: "image", cost_usd: 0.06, variant: "1K" },
            { billable: "output_image", unit: "image", cost_usd: 0.12, variant: "4K" },
          ],
        },
      ],
    };
    const byToken = { endpoints: [{ pricing: [{ billable: "output_tokens", unit: "token", cost_usd: 0.00003 }] }] };

    expect(imageUnitPrice(parseImagePricing(perImage), null)).toBe(0.04);
    expect(imageUnitPrice(parseImagePricing(byTier), "1K")).toBe(0.06);
    expect(imageUnitPrice(parseImagePricing(byTier), null)).toBeNull();
    expect(imageUnitPrice(parseImagePricing(byToken), "1K")).toBeNull();
    expect(parseImagePricing(null)).toEqual([]);
  });
});

describe("video", () => {
  it("submits the still as the first frame, with the clip's length, resolution and shape", () => {
    expect(buildVideoBody(request, still, { muteAudio: false })).toEqual({
      model: "provider/video",
      prompt: "Slow push-in toward the subject. Snow falls.",
      duration: 5,
      resolution: "720p",
      aspect_ratio: "9:16",
      frame_images: [{ type: "image_url", image_url: { url: stillUrl }, frame_type: "first_frame" }],
    });
  });

  it("switches audio off on a model that would make it", () => {
    expect(buildVideoBody(request, still, { muteAudio: true })).toMatchObject({ generate_audio: false });
  });

  it("reads the job id from the submit reply", () => {
    expect(parseSubmitResponse({ id: "job-1", polling_url: "https://x", status: "pending" })).toEqual({
      jobId: "job-1",
    });
    expect(() => parseSubmitResponse({ status: "pending" })).toThrow("accepted without an id");
    expect(() => parseSubmitResponse({ error: { message: "moderation" } })).toThrow("moderation");
  });

  it("reads every status a poll can report", () => {
    expect(parsePollResponse({ status: "pending" })).toEqual({ status: "in_progress" });
    expect(parsePollResponse({ status: "in_progress" })).toEqual({ status: "in_progress" });
    expect(parsePollResponse({ status: "completed", usage: { cost: 0.5 } })).toEqual({
      status: "completed",
      costUsd: 0.5,
    });
    expect(parsePollResponse({ status: "completed" })).toEqual({ status: "completed", costUsd: null });
    expect(parsePollResponse({ status: "failed", error: "content policy" })).toEqual({
      status: "failed",
      error: "content policy",
      costUsd: null,
    });
    expect(parsePollResponse({ status: "cancelled" })).toMatchObject({
      status: "failed",
      error: "the video job was cancelled",
    });
    expect(parsePollResponse({ status: "expired" })).toMatchObject({
      status: "failed",
      error: "the video job expired",
    });
    // A status this code does not know means "keep waiting": the attempt's timeout is the way out.
    expect(parsePollResponse({ status: "queued_for_review" })).toEqual({ status: "in_progress" });
  });

  it("submits, polls no more often than every ten seconds, and downloads the first output", async () => {
    let clock = 1_000_000;
    let status = "in_progress";
    const { fetch, calls } = fakeFetch({
      "/videos": () => json({ id: "job/1", polling_url: "https://x", status: "pending" }, 202),
      "/videos/job%2F1": () => json({ status, usage: { cost: 0.5 } }),
      "/videos/job%2F1/content?index=0": () => new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])),
    });
    const provider = createOpenRouterVideo({ apiKey: KEY, fetch, muteAudioFor: async () => true, now: () => clock });

    expect(await provider.startVideo({ clip, attemptNo: 1, request, still, signal })).toEqual({ jobId: "job/1" });
    expect(calls[0]).toMatchObject({
      url: "https://openrouter.ai/api/v1/videos",
      method: "POST",
      headers: { authorization: `Bearer ${KEY}` },
      body: { model: "provider/video", duration: 5, generate_audio: false },
    });

    expect(await provider.checkVideo({ clip, jobId: "job/1", signal })).toEqual({ status: "in_progress" });
    clock += MIN_POLL_INTERVAL_MS - 1;
    status = "completed";
    expect(await provider.checkVideo({ clip, jobId: "job/1", signal })).toEqual({ status: "in_progress" });
    expect(calls.filter((c) => c.url.endsWith("/videos/job%2F1"))).toHaveLength(1);

    clock += 1;
    expect(await provider.checkVideo({ clip, jobId: "job/1", signal })).toEqual({ status: "completed", costUsd: 0.5 });

    const bytes = await provider.downloadVideo({ clip, jobId: "job/1", signal });
    expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
    expect(calls.at(-1)).toMatchObject({
      method: "GET",
      url: "https://openrouter.ai/api/v1/videos/job%2F1/content?index=0",
    });
  });

  it("refuses an empty download", async () => {
    const { fetch } = fakeFetch({ "/videos/job-1/content?index=0": () => new Response(new Uint8Array()) });
    const provider = createOpenRouterVideo({ apiKey: KEY, fetch, muteAudioFor: async () => false });
    await expect(provider.downloadVideo({ clip, jobId: "job-1", signal })).rejects.toThrow("download was empty");
  });
});

describe("the video model check", () => {
  const wanted = { seconds: 5, resolution: "720p" };
  const good = {
    id: "provider/video",
    name: "Provider Video",
    supported_frame_images: ["first_frame", "last_frame"],
    supported_durations: [5, 10],
    supported_resolutions: ["720p", "1080p"],
    supported_aspect_ratios: ["16:9", "9:16", "1:1"],
    generate_audio: true,
    pricing_skus: { duration_seconds_with_audio_720p: "0.14", duration_seconds_without_audio_720p: "0.10" },
  };

  it("accepts a model that can animate a still at the configured length, resolution and shapes", () => {
    expect(checkVideoModel(good, wanted)).toEqual({ problem: null, muteAudio: true });
  });

  it("refuses a model that takes no first-frame image", () => {
    expect(checkVideoModel({ ...good, supported_frame_images: null }, wanted).problem).toBe(
      "provider/video takes no first-frame image, so it cannot animate a still.",
    );
  });

  it("refuses a model without the length, the resolution or a shape, and says what it offers", () => {
    const entry = {
      ...good,
      supported_durations: [4, 8],
      supported_resolutions: ["1080p"],
      supported_aspect_ratios: ["16:9"],
    };
    expect(checkVideoModel(entry, wanted).problem).toBe(
      "provider/video does not offer 5-second clips (it offers 4, 8). " +
        "provider/video does not offer 720p (it offers 1080p). " +
        "provider/video does not offer the aspect ratios 9:16 and 1:1.",
    );
  });

  it("reads the price of one second from whichever key the provider uses", () => {
    expect(videoPerSecond(good.pricing_skus, "720p", true)).toBe(0.1);
    expect(videoPerSecond(good.pricing_skus, "720p", false)).toBe(0.14);
    expect(videoPerSecond({ duration_seconds: "0.08" }, "720p", false)).toBe(0.08);
    expect(videoPerSecond({ duration_seconds: "0.08", duration_seconds_720p: "0.05" }, "720P", false)).toBe(0.05);
    expect(videoPerSecond({ cents_per_video_output_second_720p: "7" }, "720p", false)).toBeCloseTo(0.07, 10);
    expect(videoPerSecond({ cents_per_second_output: 12 }, "720p", false)).toBeCloseTo(0.12, 10);
    expect(videoPerSecond({ video_tokens: "0.000001" }, "720p", false)).toBeNull();
    expect(videoPerSecond(null, "720p", false)).toBeNull();
  });

  it("prices one clip at the configured length", () => {
    expect(describeVideoModel(good, wanted)).toEqual({
      id: "provider/video",
      name: "Provider Video",
      usd: 0.5,
      problem: null,
    });
  });
});

describe("the model lists", () => {
  const images = {
    data: [
      {
        id: "provider/image",
        name: "Provider Image",
        supported_parameters: {
          aspect_ratio: { type: "enum", values: ["1:1", "9:16", "16:9"] },
          input_references: { type: "range", min: 0, max: 3 },
        },
      },
      { id: "provider/square", supported_parameters: { aspect_ratio: { type: "enum", values: ["1:1"] } } },
    ],
  };
  const pricing = { endpoints: [{ pricing: [{ billable: "output_image", unit: "image", cost_usd: 0.04 }] }] };

  it("lists the image models with their problems, and prices only the ones that can be chosen", async () => {
    const { fetch, calls } = fakeFetch({
      "/images/models": () => json(images),
      "/images/models/provider/image/endpoints": () => json(pricing),
    });
    const catalog = createOpenRouterCatalog({ apiKey: KEY, fetch, clipSeconds: 5, clipResolution: "720p" });

    const list = await catalog.listModels("image");
    expect(list[0]).toEqual({ id: "provider/image", name: "Provider Image", usd: 0.04, problem: null });
    expect(list[1]).toMatchObject({ id: "provider/square", name: "provider/square", usd: null });
    expect(list[1]?.problem).toContain("aspect ratio");
    expect(calls.map((c) => c.url.replace("https://openrouter.ai/api/v1", ""))).toEqual([
      "/images/models",
      "/images/models/provider/image/endpoints",
    ]);
    // The lists are public: the key is not sent for them.
    expect(calls.every((c) => c.headers.authorization === undefined)).toBe(true);
  });

  it("fetches a list once for callers that follow each other, and again after a failure", async () => {
    let fail = true;
    const { fetch, calls } = fakeFetch({
      "/videos/models": () => (fail ? json({ error: { message: "upstream down" } }, 502) : json({ data: [] })),
    });
    const catalog = createOpenRouterCatalog({ apiKey: KEY, fetch, clipSeconds: 5, clipResolution: "720p" });

    await expect(catalog.listModels("video")).rejects.toThrow("upstream down");
    expect(await catalog.muteAudioFor("provider/video")).toBe(false);
    fail = false;
    expect(await catalog.describeModel("video", "provider/video")).toBeNull();
    expect(await catalog.listModels("video")).toEqual([]);
    expect(calls).toHaveLength(3);
  });
});

describe("the client's reading of replies", () => {
  it("takes the cost from usage.cost, and nothing else for a cost", () => {
    expect(reportedCost({ usage: { cost: 0.5 } })).toBe(0.5);
    expect(reportedCost({ usage: { cost: "0.5" } })).toBeNull();
    expect(reportedCost({ usage: {} })).toBeNull();
    expect(reportedCost(null)).toBeNull();
  });

  it("finds the message in either error shape", () => {
    expect(errorMessage({ error: "plain words" }, "fallback")).toBe("plain words");
    expect(errorMessage({ error: { code: 402, message: "Insufficient credits" } }, "fallback")).toBe(
      "Insufficient credits",
    );
    expect(errorMessage({}, "fallback")).toBe("fallback");
  });
});
