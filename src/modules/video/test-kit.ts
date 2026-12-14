import { randomUUID } from "node:crypto";
import type { VideoDeps } from "./deps";
import type { WorkerState } from "./engine";
import type { MediaStore } from "./media";
import type { AttemptRow, ClipRow, ClipStore, SpendRow } from "./store";
import type { ModelEntry, ModelRole, Providers, StillResult, VideoJobStatus } from "./types";

/** For unit tests: the engine's surroundings held in memory, with providers a test can script. */

type StoredAttempt = AttemptRow & { clipId: string };
type StoredSpend = SpendRow & { clipId: string | null };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** A still's bytes: a PNG signature, then a tag that tells one still from another. */
export const png = (tag: string) => Buffer.concat([PNG, Buffer.from(tag)]);

/** A ClipStore with the same guards as the Postgres one. */
export function memoryClips(now: () => Date) {
  const clips = new Map<string, ClipRow>();
  const attempts: StoredAttempt[] = [];
  const spend: StoredSpend[] = [];
  const approvals: string[] = [];

  /** One guarded update: applied only when the clip is as `when` expects. */
  const update = (id: string, when: (clip: ClipRow) => boolean, change: Partial<ClipRow>) => {
    const clip = clips.get(id);
    if (!clip || !when(clip)) return false;
    clips.set(id, { ...clip, ...change, updatedAt: now() });
    return true;
  };
  const attempt = (clipId: string, attemptNo: number) =>
    attempts.find((a) => a.clipId === clipId && a.attemptNo === attemptNo);
  const open = (a: StoredAttempt) => a.status === "starting" || a.status === "in_progress";

  const store: ClipStore = {
    async insertClip(clip) {
      const row: ClipRow = {
        id: clip.id ?? randomUUID(),
        idea: clip.idea,
        aspectRatio: clip.aspectRatio,
        preset: clip.preset,
        status: "still_pending",
        failedStep: null,
        error: null,
        imagePrompt: null,
        motionPrompt: null,
        imageModel: clip.imageModel,
        videoModel: null,
        seconds: clip.seconds,
        resolution: clip.resolution,
        hasPicture: clip.pictureFile !== undefined,
        pictureFile: clip.pictureFile ?? null,
        stillFile: null,
        stillVersion: 0,
        videoFile: null,
        approvedAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      clips.set(row.id, row);
      return row;
    },
    getClip: async (id) => clips.get(id) ?? null,
    listClips: async () => [...clips.values()].reverse(),
    async listPending() {
      const all = [...clips.values()];
      const approved = approvals.flatMap((id) => all.filter((c) => c.id === id && c.status === "video_pending"));
      return [...approved, ...all.filter((c) => c.status === "still_pending")];
    },
    listAttempts: async (clipId) =>
      attempts.filter((a) => a.clipId === clipId).sort((a, b) => a.attemptNo - b.attemptNo),
    countOpenAttempts: async () => attempts.filter(open).length,
    spendOf: async (clipId) => spend.filter((s) => s.clipId === clipId),
    spentSince: async (from) =>
      spend.filter((s) => s.createdAt.getTime() > from.getTime()).reduce((sum, s) => sum + s.usd, 0),
    async addSpend(row) {
      spend.push({
        clipId: row.clipId,
        kind: row.kind,
        model: row.model,
        usd: row.cost.usd,
        source: row.cost.source,
        createdAt: row.createdAt ?? now(),
      });
    },

    storePrompts: async (id, imagePrompt, motionPrompt) =>
      update(id, (c) => c.status === "still_pending", { imagePrompt, motionPrompt }),
    completeStill: async (id, version, file) =>
      update(id, (c) => c.status === "still_pending" && c.stillVersion === version - 1, {
        status: "still_ready",
        stillFile: file,
        stillVersion: version,
      }),
    failClip: async (id, from, step, error) =>
      update(id, (c) => c.status === from, { status: "failed", failedStep: step, error }),
    requestStill: async (id, imageModel) =>
      update(id, (c) => c.status === "still_ready", { status: "still_pending", imageModel }),
    async approve(id, videoModel) {
      const applied = update(id, (c) => c.status === "still_ready", {
        status: "video_pending",
        videoModel,
        approvedAt: now(),
      });
      if (applied) approvals.push(id);
      return applied;
    },
    async insertAttempt(clipId, attemptNo) {
      if (attempt(clipId, attemptNo)) return false;
      attempts.push({ clipId, attemptNo, status: "starting", providerJobId: null, error: null, startedAt: now() });
      return true;
    },
    async markAttemptStarted(clipId, attemptNo, jobId) {
      const a = attempt(clipId, attemptNo);
      if (a?.status === "starting") Object.assign(a, { status: "in_progress", providerJobId: jobId });
    },
    async failAttempt(clipId, attemptNo, error) {
      const a = attempt(clipId, attemptNo);
      if (a && open(a)) Object.assign(a, { status: "failed", error });
    },
    async completeVideo(clipId, attemptNo, file, row) {
      const a = attempt(clipId, attemptNo);
      if (a?.status !== "in_progress") return false;
      a.status = "completed";
      update(clipId, (c) => c.status === "video_pending", { status: "video_ready", videoFile: file });
      if (row) await store.addSpend(row);
      return true;
    },
    async deleteClip(id) {
      const clip = clips.get(id);
      if (!clip) return "missing";
      if (clip.status === "still_pending" || clip.status === "video_pending") return "busy";
      clips.delete(id);
      for (const s of spend) if (s.clipId === id) s.clipId = null;
      return clip;
    },
  };
  return { store, clips, attempts, spend };
}

export function memoryMedia() {
  const files = new Map<string, Buffer>();
  const media: MediaStore = {
    write: async (name, bytes) => void files.set(name, bytes),
    read: async (name) => files.get(name) ?? null,
    remove: async (name) => void files.delete(name),
  };
  return { media, files };
}

const MODELS: Record<ModelRole, ModelEntry> = {
  image: { id: "test/image", name: "Test Image", usd: 0.04, problem: null },
  video: { id: "test/video", name: "Test Video", usd: 0.5, problem: null },
};

/** What the scripted providers do. A test replaces the parts it cares about. */
export type Script = {
  /** The text model's replies, one for each call. The last one repeats. */
  rewrites: string[];
  /** Makes a still. `version` is 1 for the first. */
  still: (version: number) => Promise<StillResult>;
  /** What the provider says about a video job when asked. */
  job: (jobId: string) => VideoJobStatus;
  /** The provider's lists. A role set to "unreadable" cannot be loaded. */
  catalog: Record<ModelRole, ModelEntry[] | "unreadable">;
};

export const READABLE = JSON.stringify({ image_prompt: "a fox, at dusk", motion: "the fox turns its head" });

/** The engine's surroundings, all in memory. Time stands still until a test moves `clock.at`. */
export function testKit(script: Partial<Script> = {}, config: Partial<VideoDeps> = {}) {
  const clock = { at: new Date("2026-01-01T12:00:00Z") };
  const now = () => new Date(clock.at);
  const memory = memoryClips(now);
  const disk = memoryMedia();
  const choices = new Map<ModelRole, string>();
  const calls = { rewrite: 0, still: 0, start: [] as string[], check: 0, download: 0, wake: 0 };
  const play: Script = {
    rewrites: [READABLE],
    still: async (version) => ({ bytes: png(`still ${version}`), mimeType: "image/png", costUsd: 0.04 }),
    job: () => ({ status: "completed", costUsd: 0.5 }),
    catalog: { image: [MODELS.image], video: [MODELS.video] },
    ...script,
  };
  const list = (role: ModelRole) => {
    const models = play.catalog[role];
    if (models === "unreadable") throw new Error("the list could not be loaded");
    return models;
  };

  const providers: Providers = {
    text: {
      async rewrite() {
        calls.rewrite += 1;
        const text = play.rewrites[Math.min(calls.rewrite, play.rewrites.length) - 1] ?? "";
        return { text, costUsd: 0.001 };
      },
    },
    image: {
      generateStill({ version }) {
        calls.still += 1;
        return play.still(version);
      },
    },
    video: {
      async startVideo({ clip, attemptNo }) {
        const jobId = `job-${clip.id}-${attemptNo}`;
        calls.start.push(jobId);
        return { jobId };
      },
      async checkVideo({ jobId }) {
        calls.check += 1;
        return play.job(jobId);
      },
      async downloadVideo() {
        calls.download += 1;
        return Buffer.from("mp4 bytes");
      },
    },
    catalog: {
      listModels: async (role) => list(role),
      describeModel: async (role, id) => list(role).find((m) => m.id === id) ?? null,
    },
  };

  const deps: VideoDeps = {
    store: memory.store,
    media: disk.media,
    providers,
    choices: {
      get: async (role) => choices.get(role) ?? null,
      set: async (role, model) => void (model === null ? choices.delete(role) : choices.set(role, model)),
    },
    defaults: { image: MODELS.image.id, video: MODELS.video.id },
    taskModel: async () => "test/text",
    clip: { seconds: 5, resolution: "720p" },
    capUsd: 5,
    now,
    stillTimeoutMs: 60_000,
    wake: () => void (calls.wake += 1),
    ...config,
  };

  const controller = new AbortController();
  const state: WorkerState = { running: new Map(), signal: controller.signal };
  /** Waits for the steps the last pass started. */
  const settle = () => Promise.all(state.running.values());

  return { deps, state, settle, controller, clock, calls, choices, files: disk.files, ...memory };
}
