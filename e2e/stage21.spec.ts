import { expect, test } from "@playwright/test";
import { downloadBytes, resetDb } from "./helpers";
import {
  COST,
  NO_FILES,
  PHRASE,
  addSpend,
  animate,
  bringSpentTo,
  expectGoneOrDisabled,
  expectImageLoaded,
  expectNumAttr,
  fetchBytes,
  getClip,
  inspectClip,
  listClips,
  makeClip,
  openVideo,
  startClip,
  submitIdea,
  videoStatus,
  waitForClip,
  waitForClipView,
} from "./video-helpers";

test.beforeEach(resetDb);

test("E2E-77 @stage21 the page and the form", async ({ page, request }) => {
  const { cap } = (await videoStatus(request)).spend;

  await page.goto("/");
  const link = page.getByTestId("video-link");
  await expect(link).toHaveAttribute("data-module-id", "video");
  await link.click();
  await expect(page).toHaveURL(/\/video$/);

  const idea = page.getByTestId("clip-idea");
  await expect(idea).toHaveValue("");
  await expect(idea).toHaveAccessibleName(/\S/);
  await expect(page.getByTestId("clip-shape-9x16")).toBeChecked();
  await expect(page.getByTestId("clip-preset-push-in")).toBeChecked();

  // The shapes are one radio group that works by keyboard.
  await page.getByTestId("clip-shape-9x16").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("clip-shape-16x9")).toBeChecked();

  const stillCost = page.getByTestId("still-cost");
  await expectNumAttr(stillCost, "data-usd", COST.still);
  await expect(stillCost).toContainText("$0.04");
  const spend = page.getByTestId("video-spend");
  await expectNumAttr(spend, "data-spent", 0);
  await expectNumAttr(spend, "data-cap", cap);
  await expect(page.getByTestId("clip-library-item")).toHaveCount(0);

  await idea.fill("ab");
  await page.getByTestId("clip-submit").click();
  await expect(page.getByTestId("clip-idea-error")).toBeVisible();
  await expect(page).toHaveURL(/\/video$/);
  expect(await listClips(request)).toEqual([]);
});

test("E2E-78 @stage21 idea to clip", async ({ page, request }) => {
  await openVideo(page);
  const id = await submitIdea(page, "a red fox in snow", { shape: "16x9", preset: "orbit" });
  await expect(page.getByTestId("clip-view")).toHaveAttribute("data-clip-id", id);
  await expect(page.getByTestId("clip-status")).toHaveAttribute("aria-live", "polite");

  await waitForClipView(page, "still_ready");
  const still = page.getByTestId("clip-still");
  await expect(still).toHaveAttribute("data-version", "1");
  await expectImageLoaded(still);
  await expect(page.getByTestId("clip-player")).toHaveCount(0);

  const animateButton = page.getByTestId("clip-animate");
  await expectNumAttr(animateButton, "data-usd", COST.clip);
  await expect(animateButton).toContainText("$0.50");

  await page.getByTestId("clip-regenerate").click();
  await expect(still).toHaveAttribute("data-version", "2", { timeout: 10_000 });
  await waitForClipView(page, "still_ready");

  await animateButton.click();
  await waitForClipView(page, "video_pending", 5_000);
  await expectGoneOrDisabled(animateButton);
  await expectGoneOrDisabled(page.getByTestId("clip-regenerate"));

  await waitForClipView(page, "video_ready", 30_000);
  const player = page.getByTestId("clip-player");
  await expect(player).toHaveJSProperty("tagName", "VIDEO");
  await expect(player).toHaveJSProperty("controls", true);
  expect((await player.getAttribute("src")) ?? "").toMatch(new RegExp(`/api/video/clips/${id}/video$`));

  const clip = await getClip(request, id);
  const file = await downloadBytes(page, "clip-download");
  expect(file.name).toMatch(/\.mp4$/);
  expect(file.bytes.equals(await fetchBytes(request, clip.videoUrl))).toBe(true);
  expect(clip).toMatchObject({ aspectRatio: "16:9", preset: "orbit" });
});

test("E2E-79 @stage21 the library, reloading, and leaving the page", async ({ page, request }) => {
  await openVideo(page);
  const id = await submitIdea(page, "a slow river [slow-video]");
  await waitForClipView(page, "still_ready");
  await page.getByTestId("clip-animate").click();
  await waitForClipView(page, "video_pending", 5_000);

  // The clip carries on while the page is closed.
  await page.getByTestId("new-chat").click();
  await page.waitForTimeout(2_000);
  await page.getByTestId("video-link").click();
  await expect(page).toHaveURL(/\/video$/);

  const items = page.getByTestId("clip-library-item");
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute("data-clip-id", id);
  await expect(items.first()).toHaveAttribute("data-status", /^video_(pending|ready)$/);

  await items.first().click();
  await expect(page).toHaveURL(new RegExp(`/video/${id}$`));
  await waitForClipView(page, "video_ready", 30_000);

  await page.reload();
  await waitForClipView(page, "video_ready");
  await expect(page.getByTestId("clip-player")).toBeVisible();

  const second = await makeClip(request, "a red fox in snow");
  await page.goto("/video");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveAttribute("data-clip-id", second);
  await expect(items.nth(0)).toHaveAttribute("data-status", "still_ready");
  await expect(items.nth(1)).toHaveAttribute("data-clip-id", id);
});

test("E2E-80 @stage21 failure and start again", async ({ page }) => {
  await openVideo(page);
  await submitIdea(page, "a kite [fail-video]", { shape: "1x1", preset: "handheld" });
  await waitForClipView(page, "still_ready");
  await page.getByTestId("clip-animate").click();

  await waitForClipView(page, "failed", 30_000);
  const error = page.getByTestId("clip-error");
  await expect(error).toHaveAttribute("data-step", "video");
  await expect(error).toContainText("mock: provider failure");
  await expect(page.getByTestId("clip-animate")).toHaveCount(0);
  await expect(page.getByTestId("clip-player")).toHaveCount(0);

  await page.getByTestId("clip-start-again").click();
  await expect(page).toHaveURL(/\/video(\?[^/]*)?$/);
  await expect(page.getByTestId("clip-idea")).toHaveValue("a kite [fail-video]");
  await expect(page.getByTestId("clip-shape-1x1")).toBeChecked();
  await expect(page.getByTestId("clip-preset-handheld")).toBeChecked();

  await submitIdea(page, "a kite [fail-still]");
  await waitForClipView(page, "failed");
  await expect(page.getByTestId("clip-error")).toHaveAttribute("data-step", "still");
  await expect(page.getByTestId("clip-still")).toHaveCount(0);
  await expect(page.getByTestId("clip-animate")).toHaveCount(0);
});

test("E2E-81 @stage21 the cap on the page", async ({ page, request }) => {
  const a = await makeClip(request, "a red fox in snow");
  const { cap } = (await videoStatus(request)).spend;
  await bringSpentTo(request, cap - 0.3);

  // A clip no longer fits under the cap; a still does.
  await page.goto(`/video/${a}`);
  await waitForClipView(page, "still_ready");
  await expect(page.getByTestId("clip-animate")).toBeDisabled();
  await expect(page.getByTestId("video-cap-message")).toBeVisible();
  await expect(page.getByTestId("video-cap-message")).toContainText(/cap/i);
  await expect(page.getByTestId("clip-regenerate")).toBeEnabled();

  await page.goto("/video");
  await page.getByTestId("clip-idea").fill("a red fox in snow");
  await expectNumAttr(page.getByTestId("video-spend"), "data-spent", cap - 0.3);
  await expect(page.getByTestId("clip-submit")).toBeEnabled();
  await expect(page.getByTestId("video-cap-message")).toBeHidden();

  // Now a still does not fit either.
  await addSpend(request, 0.29);
  await page.reload();
  await page.getByTestId("clip-idea").fill("a red fox in snow");
  await expect(page.getByTestId("clip-submit")).toBeDisabled();
  await expect(page.getByTestId("video-cap-message")).toBeVisible();

  await page.goto(`/video/${a}`);
  await waitForClipView(page, "still_ready");
  await expect(page.getByTestId("clip-regenerate")).toBeDisabled();
});

test("E2E-82 @stage21 details and delete", async ({ page, request }) => {
  const id = await makeClip(request, "a paper boat on a pond");
  await animate(request, id);
  await waitForClip(request, id, "video_ready", 30_000);

  await page.goto(`/video/${id}`);
  await waitForClipView(page, "video_ready");
  await expect(page.getByTestId("clip-image-prompt")).toContainText("MOCK IMAGE PROMPT: a paper boat on a pond");
  await expect(page.getByTestId("clip-motion-prompt")).toContainText(
    `${PHRASE["push-in"]} MOCK MOTION: a paper boat on a pond`,
  );
  await expect(page.getByTestId("clip-models")).toContainText("mock/image");
  await expect(page.getByTestId("clip-models")).toContainText("mock/video");
  await expectNumAttr(page.getByTestId("clip-costs"), "data-total", COST.text + COST.still + COST.clip);

  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByTestId("clip-delete").click();
  await expect(page).toHaveURL(/\/video$/);
  await expect(page.getByTestId("clip-library-item")).toHaveCount(0);
  expect((await request.get(`/api/video/clips/${id}`)).status()).toBe(404);
  expect((await inspectClip(request, id)).files).toEqual(NO_FILES);

  // A clip cannot be deleted while a step is running.
  const slow = await startClip(request, "a tall ship [slow-still]");
  await page.goto(`/video/${slow}`);
  await expect(page.getByTestId("clip-view")).toHaveAttribute("data-status", "still_pending");
  await expectGoneOrDisabled(page.getByTestId("clip-delete"));
});
