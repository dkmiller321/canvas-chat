import { expect, test, type APIRequestContext } from "@playwright/test";
import { resetDb } from "./helpers";
import { sorted } from "./module-helpers";
import {
  NO_FILES,
  USD,
  animate,
  clipIdFromUrl,
  expectNumAttr,
  fetchBytes,
  getClip,
  getVideoModels,
  inspectClip,
  listClips,
  makeClip,
  makePng,
  modelOption,
  modelRow,
  optionFor,
  regenerate,
  setVideoModel,
  videoStatus,
  waitForClip,
  waitForStill,
} from "./video-helpers";

test.beforeEach(resetDb);

test("E2E-83 @stage22 the models in use", async ({ page, request }) => {
  const models = await getVideoModels(request);

  expect(models.image).toMatchObject({ current: "mock/image", saved: false });
  expect(models.image.usd).toBeCloseTo(0.04, USD);
  expect(sorted(models.image.options.map((o) => o.id))).toEqual(["mock/image", "mock/image-pro", "mock/image-square"]);
  expect(models.video).toMatchObject({ current: "mock/video", saved: false });
  expect(models.video.usd).toBeCloseTo(0.5, USD);
  expect(sorted(models.video.options.map((o) => o.id))).toEqual(["mock/video", "mock/video-pro", "mock/video-text"]);

  expect(optionFor(models.image, "mock/image-square").problem ?? "").toContain("aspect ratio");
  expect(optionFor(models.video, "mock/video-text").problem ?? "").toContain("first-frame");
  for (const id of ["mock/image", "mock/image-pro"]) expect(optionFor(models.image, id).problem, id).toBeNull();
  for (const id of ["mock/video", "mock/video-pro"]) expect(optionFor(models.video, id).problem, id).toBeNull();

  await page.goto("/video");
  await expect(page.getByTestId("video-model")).toHaveCount(2);
  const image = modelRow(page, "image");
  await expect(image).toHaveAttribute("data-model-id", "mock/image");
  await expectNumAttr(image, "data-usd", 0.04);
  await expect(image.getByTestId("video-model-default")).toHaveCount(0);
  const video = modelRow(page, "video");
  await expect(video).toHaveAttribute("data-model-id", "mock/video");
  await expectNumAttr(video, "data-usd", 0.5);
  await expect(video.getByTestId("video-model-default")).toHaveCount(0);
});

test("E2E-84 @stage22 switching models", async ({ page, request }) => {
  test.setTimeout(150_000);

  await page.goto("/video");
  const row = modelRow(page, "video");
  await row.getByTestId("video-model-change").click();
  await expect(page.getByTestId("video-model-option")).toHaveCount(3);
  const unusable = modelOption(page, "mock/video-text");
  await expect(unusable).toHaveAttribute("data-usable", "false");
  await expect(unusable).toContainText("first-frame");

  await modelOption(page, "mock/video-pro").click();
  await expect(row).toHaveAttribute("data-model-id", "mock/video-pro");
  await expectNumAttr(row, "data-usd", 1);
  await expect(row.getByTestId("video-model-default")).toBeVisible();

  await page.reload();
  await expect(modelRow(page, "video")).toHaveAttribute("data-model-id", "mock/video-pro");
  await expectNumAttr(modelRow(page, "video"), "data-usd", 1);

  // A model that cannot do the job, or does not exist, is refused and nothing changes.
  const refuse = async (role: "image" | "video", model: string, reason?: string) => {
    const res = await request.post("/api/video/models", { data: { role, model } });
    expect(res.status(), `${role} ${model}`).toBe(400);
    const { error } = (await res.json()) as { error?: unknown };
    expect(error, `${role} ${model}`).toBeTruthy();
    if (reason) expect(String(error)).toContain(reason);
  };
  await refuse("video", "mock/video-text", "first-frame");
  await refuse("video", "mock/missing");
  await refuse("image", "mock/image-square", "aspect ratio");
  const unchanged = await getVideoModels(request);
  expect(unchanged.video).toMatchObject({ current: "mock/video-pro", saved: true });
  expect(unchanged.image).toMatchObject({ current: "mock/image", saved: false });

  // The next clip is made with the new model, at its price.
  expect((await videoStatus(request)).estimates.clip).toBeCloseTo(1, USD);
  const pro = await makeClip(request, "a red fox in snow");
  await animate(request, pro);
  const proDone = await waitForClip(request, pro, "video_ready", 30_000);
  expect(proDone.videoModel).toBe("mock/video-pro");
  expect(proDone.cost.video).toBeCloseTo(1, USD);

  // A switch does not disturb a clip in progress.
  const slow = await makeClip(request, "a slow river [slow-video]");
  await animate(request, slow);
  const back = await setVideoModel(request, "video", null);
  expect(back.video).toMatchObject({ current: "mock/video", saved: false });
  const slowDone = await waitForClip(request, slow, "video_ready", 30_000);
  expect(slowDone.videoModel).toBe("mock/video-pro");
  expect(slowDone.cost.video).toBeCloseTo(1, USD);

  await setVideoModel(request, "image", "mock/image-pro");
  expect((await videoStatus(request)).estimates.still).toBeCloseTo(0.08, USD);
  const sharper = await getClip(request, await makeClip(request, "a paper boat on a pond"));
  expect(sharper.imageModel).toBe("mock/image-pro");
  expect(sharper.cost.image).toBeCloseTo(0.08, USD);

  await resetDb({ request });
  const fresh = await getVideoModels(request);
  expect(fresh.image).toMatchObject({ current: "mock/image", saved: false });
  expect(fresh.video).toMatchObject({ current: "mock/video", saved: false });
});

/** A clip posted as multipart/form-data with a picture. */
function postWithPicture(request: APIRequestContext, buffer: Buffer, name: string) {
  return request.post("/api/video/clips", {
    multipart: { idea: "a toy robot on a beach", picture: { name, mimeType: "image/png", buffer } },
  });
}

test("E2E-85 @stage22 reference picture", async ({ page, request }) => {
  test.setTimeout(150_000);
  const idea = "a toy robot on a beach";
  const plain = await getClip(request, await makeClip(request, idea));
  const plainStill = await fetchBytes(request, plain.stillUrl);

  await page.goto("/video");
  const png = await makePng(page, 2000, 1000);
  const input = page.getByTestId("clip-picture-input");
  const preview = page.getByTestId("clip-picture-preview");

  // The preview is the picture as it will be sent: shrunk to 1536 pixels on its longest side.
  await input.setInputFiles({ name: "robot.png", mimeType: "image/png", buffer: png });
  await expect(preview).toBeVisible();
  await expect
    .poll(() =>
      preview.evaluate((el) => `${(el as HTMLImageElement).naturalWidth}x${(el as HTMLImageElement).naturalHeight}`),
    )
    .toBe("1536x768");

  await page.getByTestId("clip-idea").fill(idea);
  await page.getByTestId("clip-submit").click();
  await expect(page).toHaveURL(/\/video\/[0-9a-f-]{36}$/);
  const id = clipIdFromUrl(page);

  const clip = await waitForClip(request, id, "still_ready");
  expect(clip.hasPicture).toBe(true);
  expect(clip.imagePrompt).toBe(`MOCK IMAGE PROMPT WITH PICTURE: ${idea}`);
  expect((await fetchBytes(request, clip.stillUrl)).equals(plainStill)).toBe(false);
  // The browser re-encoded the PNG before sending it.
  expect(await inspectClip(request, id)).toMatchObject({ files: { picture: true }, pictureType: "image/jpeg" });

  // A new still is made from the same picture.
  await regenerate(request, id);
  const again = await waitForStill(request, id, 2);
  expect((await fetchBytes(request, again.stillUrl)).equals(plainStill)).toBe(true);

  await animate(request, id);
  await waitForClip(request, id, "video_ready", 30_000);
  expect((await request.delete(`/api/video/clips/${id}`)).status()).toBe(204);
  expect((await inspectClip(request, id)).files).toEqual(NO_FILES);

  // A file that is not a picture is refused by the form.
  await page.goto("/video");
  await input.setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await expect(page.getByTestId("clip-picture-error")).toBeVisible();
  await expect(preview).toBeHidden();

  await input.setInputFiles({ name: "robot.png", mimeType: "image/png", buffer: png });
  await expect(preview).toBeVisible();
  await page.getByTestId("clip-picture-remove").click();
  await expect(preview).toBeHidden();

  // The API decides the type from the bytes and refuses what is not a picture or is too large.
  const before = (await listClips(request)).length;
  const posted = await postWithPicture(request, png, "robot.png");
  expect(posted.status(), await posted.text()).toBe(201);
  const direct = ((await posted.json()) as { id: string }).id;
  await waitForClip(request, direct, "still_ready");
  expect((await getClip(request, direct)).hasPicture).toBe(true);
  expect((await inspectClip(request, direct)).pictureType).toBe("image/png");

  for (const bytes of [Buffer.from("not a picture"), Buffer.alloc(6 * 1024 * 1024)]) {
    const res = await postWithPicture(request, bytes, "notes.png");
    expect(res.status(), `${bytes.length} bytes`).toBe(400);
  }
  expect(await listClips(request)).toHaveLength(before + 1);
});
