import { describe, expect, it } from "vitest";
import { advance, animateClip, createClip, deleteClip, regenerateStill, type Outcome } from "./engine";
import { png, READABLE, testKit } from "./test-kit";
import type { StillResult } from "./types";

type Kit = ReturnType<typeof testKit>;

const IDEA = { idea: "a red fox in snow", aspectRatio: "9:16", preset: "push-in" } as const;

/** One pass of the worker, and the steps it started. */
async function pass(kit: Kit) {
  await advance(kit.deps, kit.state);
  await kit.settle();
}

function valueOf<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(`refused: ${outcome.refusal.error}`);
  return outcome.value;
}

const refusalOf = (outcome: Outcome<unknown>) => (outcome.ok ? null : outcome.refusal);

async function newClip(kit: Kit, idea: string = IDEA.idea) {
  return valueOf(await createClip(kit.deps, { ...IDEA, idea })).id;
}

/** A clip whose still is ready. */
async function clipWithStill(kit: Kit, idea: string = IDEA.idea) {
  const id = await newClip(kit, idea);
  await pass(kit);
  return id;
}

const clipOf = (kit: Kit, id: string) => {
  const clip = kit.clips.get(id);
  if (!clip) throw new Error("no such clip");
  return clip;
};
const spendOf = (kit: Kit, kind: string) => kit.spend.filter((s) => s.kind === kind);
const attemptsOf = (kit: Kit, id: string) => kit.attempts.filter((a) => a.clipId === id).map((a) => a.status);

describe("the still step", () => {
  it("writes the prompts and makes the still, and records what both cost", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id)).toMatchObject({
      status: "still_ready",
      stillVersion: 1,
      imagePrompt: "a fox, at dusk",
      motionPrompt: "Slow push-in toward the subject. the fox turns its head",
      imageModel: "test/image",
      videoModel: null,
    });
    expect(kit.files.get(clipOf(kit, id).stillFile ?? "")).toEqual(png("still 1"));
    expect(kit.spend.map((s) => [s.kind, s.model, s.usd, s.source])).toEqual([
      ["text", "test/text", 0.001, "reported"],
      ["image", "test/image", 0.04, "reported"],
    ]);
    expect(kit.calls.wake).toBe(1);
  });

  it("asks once more when the reply cannot be read, and pays for both calls", async () => {
    const kit = testKit({ rewrites: ["not json", READABLE] });
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id).status).toBe("still_ready");
    expect(spendOf(kit, "text")).toHaveLength(2);
  });

  it("fails the clip at the prompts after two unreadable replies, with both calls recorded", async () => {
    const kit = testKit({ rewrites: ["not json"] });
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id)).toMatchObject({ status: "failed", failedStep: "prompts", imagePrompt: null });
    expect(clipOf(kit, id).error).toContain("did not return JSON");
    expect(kit.calls.rewrite).toBe(2);
    expect(spendOf(kit, "text")).toHaveLength(2);
    expect(kit.calls.still).toBe(0);
  });

  it("fails the clip when the still takes too long, discards the late still and still records its cost", async () => {
    const late = new Promise<StillResult>((resolve) => {
      setTimeout(() => resolve({ bytes: png("late"), mimeType: "image/png", costUsd: 0.04 }), 60);
    });
    const kit = testKit({ still: () => late }, { stillTimeoutMs: 15 });
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id)).toMatchObject({ status: "failed", failedStep: "still", stillFile: null });
    expect(clipOf(kit, id).error).toContain("took longer than");
    expect(spendOf(kit, "image")).toHaveLength(0);

    await late;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(spendOf(kit, "image").map((s) => s.usd)).toEqual([0.04]);
    expect(clipOf(kit, id)).toMatchObject({ status: "failed", stillFile: null, stillVersion: 0 });
    expect([...kit.files.keys()]).toEqual([]);
  });

  it("fails the clip at the still with the provider's reason", async () => {
    const kit = testKit({ still: () => Promise.reject(new Error("the model refused the prompt")) });
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id)).toMatchObject({
      status: "failed",
      failedStep: "still",
      error: "the model refused the prompt",
    });
    // The prompts were written and paid for.
    expect(clipOf(kit, id).imagePrompt).toBe("a fox, at dusk");
    expect(spendOf(kit, "text")).toHaveLength(1);
  });

  it("records the list price as an estimate when the provider reports no cost", async () => {
    const kit = testKit({ still: async () => ({ bytes: png("s"), mimeType: "image/png", costUsd: null }) });
    await clipWithStill(kit);

    expect(spendOf(kit, "image").map((s) => [s.usd, s.source])).toEqual([[0.04, "estimated"]]);
  });

  it("records nothing for a still with no reported cost and no list price", async () => {
    const kit = testKit({
      still: async () => ({ bytes: png("s"), mimeType: "image/png", costUsd: null }),
      catalog: {
        image: [{ id: "test/image", name: "Test Image", usd: null, problem: null }],
        video: [{ id: "test/video", name: "Test Video", usd: 0.5, problem: null }],
      },
    });
    const id = await clipWithStill(kit);

    expect(clipOf(kit, id).status).toBe("still_ready");
    expect(spendOf(kit, "image")).toHaveLength(0);
  });

  it("leaves the clip waiting when the worker is stopped mid-step", async () => {
    const kit = testKit({
      still: () =>
        new Promise<StillResult>((_resolve, reject) => {
          kit.controller.signal.addEventListener("abort", () => reject(new Error("stopped")));
        }),
    });
    const id = await newClip(kit);
    await advance(kit.deps, kit.state);
    await new Promise((resolve) => setTimeout(resolve, 5));
    kit.controller.abort();
    await kit.settle();

    expect(clipOf(kit, id)).toMatchObject({ status: "still_pending", failedStep: null, error: null });
  });
});

describe("another still", () => {
  it("replaces the still, keeps the prompts and does not call the text model again", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);
    const first = clipOf(kit, id);

    valueOf(await regenerateStill(kit.deps, id));
    expect(clipOf(kit, id).status).toBe("still_pending");
    await pass(kit);

    const second = clipOf(kit, id);
    expect(second).toMatchObject({
      status: "still_ready",
      stillVersion: 2,
      imagePrompt: first.imagePrompt,
      motionPrompt: first.motionPrompt,
    });
    expect(kit.calls.rewrite).toBe(1);
    expect(kit.files.get(second.stillFile ?? "")).toEqual(png("still 2"));
    // The first still's file is gone.
    expect([...kit.files.keys()]).toEqual([second.stillFile]);
    expect(spendOf(kit, "image")).toHaveLength(2);
  });

  it("is refused unless the still is ready", async () => {
    const kit = testKit();
    const id = await newClip(kit);

    expect(refusalOf(await regenerateStill(kit.deps, id))).toMatchObject({ status: 409, code: "state" });
    expect(refusalOf(await animateClip(kit.deps, id))).toMatchObject({ status: 409, code: "state" });
    expect(refusalOf(await deleteClip(kit.deps, id))).toMatchObject({ status: 409, code: "state" });
    expect(refusalOf(await regenerateStill(kit.deps, "00000000-0000-0000-0000-000000000000"))?.status).toBe(404);
  });
});

describe("animate", () => {
  it("starts no video job until it is asked for", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);
    await pass(kit);
    await pass(kit);

    expect(kit.calls.start).toEqual([]);
    expect(attemptsOf(kit, id)).toEqual([]);
  });

  it("makes the clip from its still, and records the model and the cost", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);

    valueOf(await animateClip(kit.deps, id));
    expect(clipOf(kit, id)).toMatchObject({ status: "video_pending", videoModel: "test/video" });
    await pass(kit); // submits
    await pass(kit); // asks, and downloads

    const clip = clipOf(kit, id);
    expect(clip.status).toBe("video_ready");
    expect(kit.files.get(clip.videoFile ?? "")).toEqual(Buffer.from("mp4 bytes"));
    expect(attemptsOf(kit, id)).toEqual(["completed"]);
    expect(spendOf(kit, "video").map((s) => [s.model, s.usd, s.source])).toEqual([["test/video", 0.5, "reported"]]);
  });

  it("starts one job when two requests arrive at the same moment", async () => {
    const kit = testKit({ job: () => ({ status: "in_progress" }) });
    const id = await clipWithStill(kit);

    const outcomes = await Promise.all([animateClip(kit.deps, id), animateClip(kit.deps, id)]);
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    expect(outcomes.map(refusalOf).find((r) => r !== null)).toMatchObject({ status: 409, code: "state" });

    // Two workers looking at the clip at the same moment still submit once.
    await Promise.all([advance(kit.deps, kit.state), advance(kit.deps, kit.state)]);
    await kit.settle();
    await pass(kit);

    expect(kit.calls.start).toHaveLength(1);
    expect(attemptsOf(kit, id)).toEqual(["in_progress"]);
  });

  it("keeps at most two jobs in flight, and starts clips in the order they were approved", async () => {
    let finished = false;
    const kit = testKit({ job: () => (finished ? { status: "completed", costUsd: 0.5 } : { status: "in_progress" }) });
    const a = await clipWithStill(kit, "clip a");
    const b = await clipWithStill(kit, "clip b");
    const c = await clipWithStill(kit, "clip c");
    for (const id of [c, a, b]) valueOf(await animateClip(kit.deps, id));

    await pass(kit);
    await pass(kit);
    expect(kit.calls.start).toEqual([`job-${c}-1`, `job-${a}-1`]);
    expect(attemptsOf(kit, b)).toEqual([]);
    expect(clipOf(kit, b).status).toBe("video_pending");

    finished = true;
    await pass(kit); // the first two finish
    await pass(kit); // the third starts
    await pass(kit);
    expect(kit.calls.start).toEqual([`job-${c}-1`, `job-${a}-1`, `job-${b}-1`]);
    expect([a, b, c].map((id) => clipOf(kit, id).status)).toEqual(["video_ready", "video_ready", "video_ready"]);
  });

  it("retries a failed attempt once, then fails the clip with the provider's reason", async () => {
    const kit = testKit({ job: () => ({ status: "failed", error: "provider failure", costUsd: null }) });
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    for (let i = 0; i < 6; i += 1) await pass(kit);

    expect(clipOf(kit, id)).toMatchObject({ status: "failed", failedStep: "video", error: "provider failure" });
    expect(attemptsOf(kit, id)).toEqual(["failed", "failed"]);
    expect(kit.calls.start).toHaveLength(2);
    expect(spendOf(kit, "video")).toHaveLength(0);
    // The still is kept, and the clip can be deleted.
    expect(clipOf(kit, id).stillFile).not.toBeNull();
    valueOf(await deleteClip(kit.deps, id));
    expect([...kit.files.keys()]).toEqual([]);
  });

  it("finishes on the second attempt when the first one fails", async () => {
    const kit = testKit({
      job: (jobId) =>
        jobId.endsWith("-1")
          ? { status: "failed", error: "provider failure", costUsd: null }
          : { status: "completed", costUsd: 0.5 },
    });
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    for (let i = 0; i < 4; i += 1) await pass(kit);

    expect(clipOf(kit, id).status).toBe("video_ready");
    expect(attemptsOf(kit, id)).toEqual(["failed", "completed"]);
    expect(spendOf(kit, "video").map((s) => s.usd)).toEqual([0.5]);
  });

  it("picks a job up again after a restart, without submitting it again", async () => {
    let finished = false;
    const kit = testKit({ job: () => (finished ? { status: "completed", costUsd: 0.5 } : { status: "in_progress" }) });
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    await pass(kit);
    expect(attemptsOf(kit, id)).toEqual(["in_progress"]);

    // A new worker knows nothing but the rows.
    const restarted = { running: new Map<string, Promise<void>>(), signal: new AbortController().signal };
    finished = true;
    await advance(kit.deps, restarted);
    await Promise.all(restarted.running.values());

    expect(clipOf(kit, id).status).toBe("video_ready");
    expect(kit.calls.start).toHaveLength(1);
    expect(attemptsOf(kit, id)).toEqual(["completed"]);
  });

  it("fails an attempt that a restart left without a job, and tries again", async () => {
    const kit = testKit({ job: () => ({ status: "in_progress" }) });
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    // The server stopped between recording the attempt and hearing back from the provider.
    await kit.store.insertAttempt(id, 1, {
      model: "test/video",
      prompt: "p",
      duration: 5,
      resolution: "720p",
      aspect_ratio: "9:16",
      frame_type: "first_frame",
    });

    await pass(kit);
    expect(kit.calls.start).toEqual([]);

    kit.clock.at = new Date(kit.clock.at.getTime() + 61_000);
    await pass(kit); // the lost attempt is failed
    await pass(kit); // the second one starts
    expect(kit.attempts.map((a) => [a.attemptNo, a.status, a.error])).toEqual([
      [1, "failed", "lost on restart"],
      [2, "in_progress", null],
    ]);
    expect(kit.calls.start).toEqual([`job-${id}-2`]);
  });

  it("records the cost of a finished job whose file could not be saved, and tries again", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    kit.deps.providers.video.downloadVideo = () => Promise.reject(new Error("connection reset"));
    await pass(kit);
    await pass(kit);

    expect(kit.attempts.map((a) => [a.status, a.error])).toEqual([
      ["failed", "the clip could not be saved: connection reset"],
    ]);
    expect(spendOf(kit, "video").map((s) => s.usd)).toEqual([0.5]);
    expect(clipOf(kit, id).status).toBe("video_pending");
  });
});

describe("the spending cap", () => {
  const spend = (kit: Kit, usd: number) =>
    kit.store.addSpend({ clipId: null, kind: "video", model: "test", cost: { usd, source: "reported" } });

  it("refuses a new clip, another still and Animate when the step would pass the cap", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit); // 0.041 spent

    await spend(kit, 4.5); // 4.541: a clip (0.50) no longer fits, a still (0.04) does
    expect(refusalOf(await animateClip(kit.deps, id))).toMatchObject({ status: 429, code: "cap" });
    expect(clipOf(kit, id).status).toBe("still_ready");
    valueOf(await regenerateStill(kit.deps, id));
    await pass(kit); // 4.581

    await spend(kit, 0.4); // 4.981: a still no longer fits either
    expect(refusalOf(await regenerateStill(kit.deps, id))).toMatchObject({ status: 429, code: "cap" });
    expect(refusalOf(await createClip(kit.deps, IDEA))).toMatchObject({ status: 429, code: "cap" });
    expect(kit.clips.size).toBe(1);
    expect(kit.calls.start).toEqual([]);
  });

  it("allows a step that brings the spend exactly to the cap", async () => {
    const kit = testKit();
    await spend(kit, 4.96);
    expect((await createClip(kit.deps, IDEA)).ok).toBe(true);
  });

  it("does not count spend older than 24 hours", async () => {
    const kit = testKit();
    await kit.store.addSpend({
      clipId: null,
      kind: "video",
      model: "test",
      cost: { usd: 100, source: "reported" },
      createdAt: new Date(kit.clock.at.getTime() - 25 * 60 * 60 * 1000),
    });
    expect((await createClip(kit.deps, IDEA)).ok).toBe(true);
  });

  it("does not stop a clip that was already approved", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    await spend(kit, 5);
    await pass(kit);
    await pass(kit);

    expect(clipOf(kit, id).status).toBe("video_ready");
  });

  it("allows a step with no known price until the cap is reached", async () => {
    const unpriced = {
      catalog: {
        image: [{ id: "test/image", name: "Test Image", usd: null, problem: null }],
        video: [{ id: "test/video", name: "Test Video", usd: null, problem: null }],
      },
    };
    const kit = testKit(unpriced);
    await spend(kit, 4.99);
    expect((await createClip(kit.deps, IDEA)).ok).toBe(true);
    await spend(kit, 0.01);
    expect(refusalOf(await createClip(kit.deps, IDEA))).toMatchObject({ status: 429, code: "cap" });
  });
});

describe("delete", () => {
  it("removes the clip and its files, and keeps what was spent", async () => {
    const kit = testKit();
    const id = await clipWithStill(kit);
    valueOf(await animateClip(kit.deps, id));
    await pass(kit);
    await pass(kit);
    expect(kit.files.size).toBe(2);

    valueOf(await deleteClip(kit.deps, id));
    expect(kit.clips.size).toBe(0);
    expect(kit.files.size).toBe(0);
    expect(kit.spend.reduce((sum, s) => sum + s.usd, 0)).toBeCloseTo(0.541, 6);
    expect(refusalOf(await deleteClip(kit.deps, id))?.status).toBe(404);
  });
});
