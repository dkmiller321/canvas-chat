import { expect, test, type APIRequestContext } from "@playwright/test";
import { createDocument, getArtifact, resetDb } from "./helpers";
import {
  COST,
  NO_FILES,
  PHRASE,
  USD,
  addSpend,
  animate,
  bringSpentTo,
  expectCost,
  expectRefused,
  fetchBytes,
  getClip,
  inspectClip,
  listClips,
  makeClip,
  postClip,
  regenerate,
  sleep,
  spent,
  startClip,
  videoStatus,
  waitForClip,
  waitForStill,
  type ClipRequest,
} from "./video-helpers";

// Stage 20 has no page: these scenarios use the API only (docs/E2E_TESTS.md §7.1).
test.beforeEach(resetDb);

const clipUrl = (id: string, action = "") => `/api/video/clips/${id}${action}`;

/** Regenerate and animate are both refused with `state`. */
async function expectLocked(request: APIRequestContext, id: string) {
  await expectRefused(await request.post(clipUrl(id, "/regenerate")), 409, "state");
  await expectRefused(await request.post(clipUrl(id, "/animate")), 409, "state");
}

test("E2E-69 @stage20 idea to still", async ({ request }) => {
  const status = await videoStatus(request);
  expect(status.ready).toBe(true);
  expect(status.problems).toEqual([]);
  expect(status.models).toMatchObject({ image: "mock/image", video: "mock/video" });
  expect(status.clip).toEqual({ seconds: 5, resolution: "720p" });
  expect(status.estimates.still).toBeCloseTo(COST.still, USD);
  expect(status.estimates.clip).toBeCloseTo(COST.clip, USD);

  const id = await startClip(request, "  a red fox in snow  ");
  const clip = await waitForClip(request, id, "still_ready");
  expect(clip).toMatchObject({
    idea: "a red fox in snow",
    aspectRatio: "9:16",
    preset: "push-in",
    seconds: 5,
    resolution: "720p",
    imageModel: "mock/image",
    videoModel: null,
    hasPicture: false,
    stillVersion: 1,
    attempts: [],
    failedStep: null,
    imagePrompt: "MOCK IMAGE PROMPT: a red fox in snow",
    motionPrompt: `${PHRASE["push-in"]} MOCK MOTION: a red fox in snow`,
    videoUrl: null,
  });

  const still = await request.get(clip.stillUrl ?? "");
  expect(still.status()).toBe(200);
  expect(still.headers()["content-type"]).toContain("image/png");
  expect((await still.body()).length).toBeGreaterThan(0);
  expect((await request.get(clipUrl(id, "/video"))).status()).toBe(404);
  expectCost(clip.cost, { text: COST.text, image: COST.still, video: 0 });

  const wide = await getClip(
    request,
    await makeClip(request, "a red fox in snow", { aspectRatio: "16:9", preset: "orbit" }),
  );
  expect(wide).toMatchObject({ aspectRatio: "16:9", preset: "orbit" });
  expect(wide.motionPrompt?.startsWith(`${PHRASE.orbit} `)).toBe(true);

  const refused: ClipRequest[] = [
    { idea: "ab" },
    { idea: "x".repeat(301) },
    {},
    { idea: "a red fox in snow", aspectRatio: "4:3" },
    { idea: "a red fox in snow", preset: "zoom" },
  ];
  for (const body of refused) {
    const res = await postClip(request, body);
    expect(res.status(), JSON.stringify(body)).toBe(400);
    expect(((await res.json()) as { error?: unknown }).error, JSON.stringify(body)).toBeTruthy();
  }
  expect((await request.get(clipUrl("00000000-0000-0000-0000-000000000000"))).status()).toBe(404);
});

test("E2E-70 @stage20 another still", async ({ request }) => {
  const id = await makeClip(request, "a red fox in snow");
  const first = await getClip(request, id);
  const firstBytes = await fetchBytes(request, first.stillUrl);

  await regenerate(request, id);
  const second = await waitForStill(request, id, 2);
  expect(second.stillUrl).not.toBe(first.stillUrl);
  expect((await fetchBytes(request, second.stillUrl)).equals(firstBytes)).toBe(false);
  expect(second.imagePrompt).toBe(first.imagePrompt);
  expect(second.motionPrompt).toBe(first.motionPrompt);
  expect(second.cost.image).toBeCloseTo(2 * COST.still, USD);

  await regenerate(request, id);
  const third = await waitForStill(request, id, 3);
  expect(third.cost.image).toBeCloseTo(3 * COST.still, USD);

  // Nothing can be done to a clip while its still is being made.
  const slow = await startClip(request, "a tall ship [slow-still]");
  expect((await getClip(request, slow)).status).toBe("still_pending");
  await expectLocked(request, slow);
  await expectRefused(await request.delete(clipUrl(slow)), 409, "state");
});

test("E2E-71 @stage20 animate", async ({ request }) => {
  const id = await makeClip(request, "a red fox in snow");

  // No video is made until Animate.
  await sleep(3_000);
  const waiting = await getClip(request, id);
  expect(waiting.status).toBe("still_ready");
  expect(waiting.attempts).toEqual([]);
  expect((await inspectClip(request, id)).submissions).toBe(0);

  await animate(request, id);
  expect(await getClip(request, id)).toMatchObject({ status: "video_pending", videoModel: "mock/video" });
  await expectRefused(await request.post(clipUrl(id, "/animate")), 409, "state");

  const done = await waitForClip(request, id, "video_ready", 30_000);
  expect(done.attempts.map((a) => a.status)).toEqual(["completed"]);

  const videoUrl = done.videoUrl ?? "";
  const video = await request.get(videoUrl);
  expect(video.status()).toBe(200);
  expect(video.headers()["content-type"]).toContain("video/mp4");
  expect((await video.body()).length).toBeGreaterThan(0);

  const range = await request.get(videoUrl, { headers: { range: "bytes=0-99" } });
  expect(range.status()).toBe(206);
  expect((await range.body()).length).toBe(100);

  const download = await request.get(`${videoUrl}?download=1`);
  expect(download.headers()["content-disposition"] ?? "").toMatch(/^attachment/);

  expectCost(done.cost, { text: COST.text, image: COST.still, video: COST.clip });
  expect((await inspectClip(request, id)).submissions).toBe(1);
  await expectLocked(request, id);
});

test("E2E-72 @stage20 retry and failure", async ({ request }) => {
  test.setTimeout(120_000);

  const flaky = await makeClip(request, "a kite [flaky-video]");
  await animate(request, flaky);
  const recovered = await waitForClip(request, flaky, "video_ready", 30_000);
  expect(recovered.attempts.map((a) => a.status)).toEqual(["failed", "completed"]);
  expect(recovered.attempts[0]?.error ?? "").toContain("mock: provider failure");
  expect(recovered.cost.video).toBeCloseTo(COST.clip, USD);
  expect((await inspectClip(request, flaky)).submissions).toBe(2);

  const broken = await makeClip(request, "a kite [fail-video]");
  await animate(request, broken);
  const failed = await waitForClip(request, broken, "failed", 30_000);
  expect(failed.failedStep).toBe("video");
  expect(failed.error ?? "").toContain("mock: provider failure");
  expect(failed.attempts.map((a) => a.status)).toEqual(["failed", "failed"]);
  expect(failed.videoUrl).toBeNull();
  expect((await request.get(clipUrl(broken, "/video"))).status()).toBe(404);
  expect((await request.get(failed.stillUrl ?? "")).status()).toBe(200);
  expect(failed.cost.video).toBe(0);
  expect((await request.delete(clipUrl(broken))).status()).toBe(204);

  const noStill = await startClip(request, "a kite [fail-still]");
  const stillFailed = await waitForClip(request, noStill, "failed");
  expect(stillFailed.failedStep).toBe("still");
  expect(stillFailed.error ?? "").toContain("mock: image failure");
  expect(stillFailed.stillUrl).toBeNull();
  expect(stillFailed.attempts).toEqual([]);
  expectCost(stillFailed.cost, { text: COST.text, image: 0, video: 0 });
  await expectLocked(request, noStill);

  // An unreadable reply is asked for again, and both calls are paid for.
  const reasked = await makeClip(request, "a kite [flaky-rewrite]");
  const rows = (await inspectClip(request, reasked)).spend;
  expect(rows.filter((r) => r.kind === "text")).toHaveLength(2);
});

test("E2E-73 @stage20 restart", async ({ request }) => {
  const id = await makeClip(request, "a slow river [slow-video]");
  await animate(request, id);
  await expect
    .poll(async () => (await getClip(request, id)).attempts[0]?.status, { timeout: 10_000 })
    .toBe("in_progress");

  expect((await request.post("/api/test/video/restart")).status()).toBe(200);

  const done = await waitForClip(request, id, "video_ready", 30_000);
  expect(done.attempts.map((a) => a.status)).toEqual(["completed"]);
  expect((await inspectClip(request, id)).submissions).toBe(1);
});

test("E2E-74 @stage20 spend rows and the list", async ({ page, request }) => {
  const docId = await createDocument(page);
  const { taskModel } = (await (await request.get("/api/settings")).json()) as { taskModel: string };

  const first = await makeClip(request, "first clip");
  const second = await makeClip(request, "second clip");
  await animate(request, second);
  const done = await waitForClip(request, second, "video_ready", 30_000);

  const list = await listClips(request);
  expect(list.map((c) => c.id)).toEqual([second, first]);
  for (const c of list) expect(c.stillUrl, c.idea).toBeTruthy();

  const rows = (await inspectClip(request, second)).spend;
  expect(rows.map((r) => [r.kind, r.model, r.source])).toEqual([
    ["text", taskModel, "reported"],
    ["image", "mock/image", "reported"],
    ["video", "mock/video", "reported"],
  ]);
  expect(rows[0]?.usd).toBeCloseTo(COST.text, USD);
  expect(rows[1]?.usd).toBeCloseTo(COST.still, USD);
  expect(rows[2]?.usd).toBeCloseTo(COST.clip, USD);

  const total = 2 * (COST.text + COST.still) + COST.clip;
  expect(await spent(request)).toBeCloseTo(total, USD);

  // Deleting removes the clip and its files, and keeps what was spent.
  expect((await request.delete(clipUrl(second))).status()).toBe(204);
  expect((await request.get(clipUrl(second))).status()).toBe(404);
  expect((await request.get(done.stillUrl ?? "")).status()).toBe(404);
  expect((await request.get(done.videoUrl ?? "")).status()).toBe(404);
  expect((await inspectClip(request, second)).files).toEqual(NO_FILES);
  expect((await listClips(request)).map((c) => c.id)).toEqual([first]);
  expect(await spent(request)).toBeCloseTo(total, USD);

  // The user's data is untouched.
  expect((await (await request.get("/api/conversations")).json()) as unknown[]).toHaveLength(1);
  expect((await getArtifact(request, docId)).currentVersion?.versionNo).toBe(1);

  await resetDb({ request });
  expect(await listClips(request)).toEqual([]);
  expect(await spent(request)).toBe(0);
});

test("E2E-75 @stage20 the cap", async ({ request }) => {
  const { spend } = await videoStatus(request);
  expect(spend.last24h).toBe(0);
  expect(spend.cap).toBeGreaterThan(1);
  const cap = spend.cap;

  const a = await makeClip(request, "a red fox in snow");
  const afterStill = COST.text + COST.still;
  expect(await spent(request)).toBeCloseTo(afterStill, USD);

  // Spend older than 24 hours does not count.
  await addSpend(request, 100, 25);
  expect(await spent(request)).toBeCloseTo(afterStill, USD);

  // A clip does not fit under the cap any more, and a still does.
  await bringSpentTo(request, cap - 0.3);
  await expectRefused(await request.post(clipUrl(a, "/animate")), 429, "cap");
  expect(await getClip(request, a)).toMatchObject({ status: "still_ready", attempts: [] });
  expect((await inspectClip(request, a)).submissions).toBe(0);

  await regenerate(request, a);
  await waitForStill(request, a, 2);
  expect(await spent(request)).toBeCloseTo(cap - 0.3 + COST.still, USD);

  // Now a still does not fit either.
  await addSpend(request, 0.25);
  await expectRefused(await request.post(clipUrl(a, "/regenerate")), 429, "cap");
  await expectRefused(await postClip(request, { idea: "one more clip" }), 429, "cap");
  expect(await listClips(request)).toHaveLength(1);
});

test("E2E-76 @stage20 two jobs at a time, and approved clips finish", async ({ request }) => {
  test.setTimeout(150_000);
  const first = await startClip(request, "river one [slow-video]");
  const second = await startClip(request, "river two [slow-video]");
  const third = await startClip(request, "river three [slow-video]");
  const ids = [first, second, third];
  for (const id of ids) await waitForClip(request, id, "still_ready");
  for (const id of ids) await animate(request, id);

  await expect
    .poll(
      async () => [(await getClip(request, first)).attempts.length, (await getClip(request, second)).attempts.length],
      { timeout: 5_000 },
    )
    .toEqual([1, 1]);
  expect(await getClip(request, third)).toMatchObject({ status: "video_pending", attempts: [] });

  // Reaching the cap afterwards stops new work, not the clips already approved.
  await addSpend(request, (await videoStatus(request)).spend.cap);
  for (const id of ids) {
    await waitForClip(request, id, "video_ready", 60_000);
    expect((await inspectClip(request, id)).submissions, id).toBe(1);
  }
  await expectRefused(await postClip(request, { idea: "one more clip" }), 429, "cap");
});
