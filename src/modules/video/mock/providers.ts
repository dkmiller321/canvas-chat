import { sleep } from "@/lib/llm/mock";
import { missingShapes } from "../presets";
import type { Catalog, ImageProvider, ModelEntry, ModelRole, Providers, TextProvider, VideoProvider } from "../types";
import { fixture, type FixtureName } from "./fixtures";

/**
 * The scripted providers of MOCK_LLM=1: mock scripts S37 to S46 and the mock model
 * lists (docs/E2E_TESTS.md §7.1 and §7.4). No network and no keys.
 */

/** A trigger is a bracketed word anywhere in the idea. */
export function triggers(idea: string) {
  const text = idea.toLowerCase();
  const has = (word: string) => text.includes(`[${word}]`);
  return {
    flakyRewrite: has("flaky-rewrite"),
    slowStill: has("slow-still"),
    failStill: has("fail-still"),
    slowVideo: has("slow-video"),
    failVideo: has("fail-video"),
    flakyVideo: has("flaky-video"),
  };
}

export const MOCK_DEFAULT_MODELS: Record<ModelRole, string> = { image: "mock/image", video: "mock/video" };

/** The mock model lists. A video price is for one second. */
const MOCK_MODELS: Record<ModelRole, readonly ModelEntry[]> = {
  image: [
    { id: "mock/image", name: "Mock Image", usd: 0.04, problem: null },
    { id: "mock/image-pro", name: "Mock Image Pro", usd: 0.08, problem: null },
    {
      id: "mock/image-square",
      name: "Mock Image Square",
      usd: 0.04,
      problem: missingShapes("mock/image-square", ["9:16", "16:9"]),
    },
  ],
  video: [
    { id: "mock/video", name: "Mock Video", usd: 0.1, problem: null },
    { id: "mock/video-pro", name: "Mock Video Pro", usd: 0.2, problem: null },
    {
      id: "mock/video-text",
      name: "Mock Video Text",
      usd: 0.1,
      problem: "mock/video-text takes no first-frame image, so it cannot animate a still.",
    },
  ],
};

const listed = (role: ModelRole, id: string) => MOCK_MODELS[role].find((m) => m.id === id) ?? null;

type MockJob = { clipId: string; idea: string; attemptNo: number; model: string; seconds: number; submittedAt: number };
type MockState = {
  /** The video jobs the mock provider has received, by job id. */
  jobs: Map<string, MockJob>;
  /** Rewrite replies sent so far, by clip id. */
  rewrites: Map<string, number>;
};

// The mock provider stands in for a service outside the app, so what it knows is kept
// apart from the worker: a worker restart does not clear it. On globalThis because Next
// bundles the instrumentation hook and each route separately.
const holder = globalThis as typeof globalThis & { __videoMockState?: MockState };
const state = () => (holder.__videoMockState ??= { jobs: new Map(), rewrites: new Map() });

/** POST /api/test/reset. */
export function resetMockState() {
  holder.__videoMockState = undefined;
}

/** The number of video jobs the mock provider has received for a clip since the last reset. */
export const mockSubmissions = (clipId: string) => [...state().jobs.values()].filter((j) => j.clipId === clipId).length;

const TEXT_COST = 0.001;

const mockText: TextProvider = {
  async rewrite({ clip, hasPicture, signal }) {
    await sleep(200, signal);
    const call = (state().rewrites.get(clip.id) ?? 0) + 1;
    state().rewrites.set(clip.id, call);
    if (triggers(clip.idea).flakyRewrite && call === 1) return { text: "not json", costUsd: TEXT_COST }; // S38
    const label = hasPicture ? "MOCK IMAGE PROMPT WITH PICTURE" : "MOCK IMAGE PROMPT"; // S46 : S37
    const text = JSON.stringify({ image_prompt: `${label}: ${clip.idea}`, motion: `MOCK MOTION: ${clip.idea}` });
    return { text, costUsd: TEXT_COST };
  },
};

const mockImage: ImageProvider = {
  async generateStill({ clip, model, version, reference, signal }) {
    const script = triggers(clip.idea);
    await sleep(script.slowStill ? 5000 : 600, signal); // S40 : S39
    if (script.failStill) throw new Error("mock: image failure"); // S41
    // S46 swaps the two fixtures, so a test can tell that the picture reached this provider.
    const [odd, even]: [FixtureName, FixtureName] = reference
      ? ["still-b.png", "still-a.png"]
      : ["still-a.png", "still-b.png"];
    return {
      bytes: fixture(version % 2 === 1 ? odd : even),
      mimeType: "image/png",
      costUsd: listed("image", model)?.usd ?? null,
    };
  },
};

const mockVideo: VideoProvider = {
  async startVideo({ clip, attemptNo, request }) {
    const jobId = `mock-job-${clip.id}-${attemptNo}`;
    state().jobs.set(jobId, {
      clipId: clip.id,
      idea: clip.idea,
      attemptNo,
      model: request.model,
      seconds: request.duration,
      submittedAt: Date.now(),
    });
    return { jobId };
  },
  async checkVideo({ jobId }) {
    const job = state().jobs.get(jobId);
    // The mock's jobs do not outlive the server process, as a real provider's would.
    if (!job) return { status: "failed", error: "mock: the job is unknown", costUsd: null };
    const elapsed = Date.now() - job.submittedAt;
    const script = triggers(job.idea);
    if (script.failVideo || (script.flakyVideo && job.attemptNo === 1)) {
      // S44, and attempt 1 of S45
      return elapsed < 1000
        ? { status: "in_progress" }
        : { status: "failed", error: "mock: provider failure", costUsd: null };
    }
    if (elapsed < (script.slowVideo ? 8000 : 2000)) return { status: "in_progress" }; // S43 : S42
    const perSecond = listed("video", job.model)?.usd ?? null;
    return { status: "completed", costUsd: perSecond === null ? null : perSecond * job.seconds };
  },
  async downloadVideo() {
    return fixture("clip.mp4");
  },
};

/** The mock lists. A video model's price is given for one clip of `clipSeconds`. */
export function createMockCatalog(clipSeconds: number): Catalog {
  const priced = (role: ModelRole, entry: ModelEntry): ModelEntry =>
    role === "video" && entry.usd !== null ? { ...entry, usd: entry.usd * clipSeconds } : entry;
  return {
    async listModels(role) {
      return MOCK_MODELS[role].map((entry) => priced(role, entry));
    },
    async describeModel(role, id) {
      const entry = listed(role, id);
      return entry ? priced(role, entry) : null;
    },
  };
}

export const createMockProviders = (clipSeconds: number): Providers => ({
  text: mockText,
  image: mockImage,
  video: mockVideo,
  catalog: createMockCatalog(clipSeconds),
});
