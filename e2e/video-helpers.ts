import { expect, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";

/** Shapes of the video API (docs/E2E_TESTS.md §7.1 and §7.2). */
export type ClipStatus = "still_pending" | "still_ready" | "video_pending" | "video_ready" | "failed";
export type Attempt = {
  attemptNo: number;
  status: "starting" | "in_progress" | "completed" | "failed";
  error: string | null;
};
export type ClipCost = { text: number; image: number; video: number; total: number };
export type Clip = {
  id: string;
  idea: string;
  aspectRatio: string;
  preset: string;
  status: ClipStatus;
  failedStep: "prompts" | "still" | "video" | null;
  error: string | null;
  imagePrompt: string | null;
  motionPrompt: string | null;
  imageModel: string | null;
  videoModel: string | null;
  seconds: number;
  resolution: string;
  hasPicture: boolean;
  stillVersion: number;
  stillUrl: string | null;
  videoUrl: string | null;
  attempts: Attempt[];
  cost: ClipCost;
  createdAt: string;
};
export type ClipSummary = {
  id: string;
  idea: string;
  status: ClipStatus;
  aspectRatio: string;
  stillUrl: string | null;
  createdAt: string;
};
export type VideoStatus = {
  ready: boolean;
  problems: string[];
  models: { text: string; image: string | null; video: string | null };
  clip: { seconds: number; resolution: string };
  estimates: { still: number | null; clip: number | null };
  spend: { last24h: number; cap: number };
};
export type SpendRow = {
  kind: "text" | "image" | "video";
  model: string;
  usd: number;
  source: "reported" | "estimated";
};
export type ClipInspection = {
  submissions: number;
  spend: SpendRow[];
  files: { still: boolean; video: boolean; picture: boolean };
  pictureType: string | null;
};
export type ModelOption = { id: string; name: string; usd: number | null; problem: string | null };
export type RoleModels = { current: string | null; saved: boolean; usd: number | null; options: ModelOption[] };
export type VideoModels = { image: RoleModels; video: RoleModels };
export type ClipRequest = { idea?: string; aspectRatio?: string; preset?: string };

/** What the default mock models report for each call (§7.1, §7.4). */
export const COST = { text: 0.001, still: 0.04, clip: 0.5 };

/** The fixed phrase each camera move puts at the start of the motion prompt (§7.3). */
export const PHRASE = {
  "push-in": "Slow push-in toward the subject.",
  orbit: "Slow orbit around the subject.",
  handheld: "Handheld camera follows the subject.",
  "locked-off": "Locked-off camera, only the subject moves.",
} as const;

/** `toBeCloseTo` digits for dollars: within a tenth of a cent. */
export const USD = 3;

export const NO_FILES = { still: false, video: false, picture: false };

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// --- The API ---

export async function videoStatus(request: APIRequestContext): Promise<VideoStatus> {
  const res = await request.get("/api/video/status");
  expect(res.status()).toBe(200);
  return (await res.json()) as VideoStatus;
}

export async function spent(request: APIRequestContext): Promise<number> {
  return (await videoStatus(request)).spend.last24h;
}

export function postClip(request: APIRequestContext, body: ClipRequest): Promise<APIResponse> {
  return request.post("/api/video/clips", { data: body });
}

/** Create a clip and return its id without waiting for the still. */
export async function startClip(request: APIRequestContext, idea: string, extra: ClipRequest = {}): Promise<string> {
  const res = await postClip(request, { idea, ...extra });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

export async function getClip(request: APIRequestContext, id: string): Promise<Clip> {
  const res = await request.get(`/api/video/clips/${id}`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Clip;
}

export async function listClips(request: APIRequestContext): Promise<ClipSummary[]> {
  const res = await request.get("/api/video/clips");
  expect(res.status()).toBe(200);
  return (await res.json()) as ClipSummary[];
}

export async function waitForClip(
  request: APIRequestContext,
  id: string,
  status: ClipStatus,
  timeout = 10_000,
): Promise<Clip> {
  await expect.poll(async () => (await getClip(request, id)).status, { timeout }).toBe(status);
  return getClip(request, id);
}

/** Wait until the clip shows still number `version`, ready. */
export async function waitForStill(request: APIRequestContext, id: string, version: number): Promise<Clip> {
  await expect
    .poll(
      async () => {
        const clip = await getClip(request, id);
        return `${clip.status} v${clip.stillVersion}`;
      },
      { timeout: 10_000 },
    )
    .toBe(`still_ready v${version}`);
  return getClip(request, id);
}

/** "Make a clip" (§7.5): create it and wait for its still. */
export async function makeClip(request: APIRequestContext, idea: string, extra: ClipRequest = {}): Promise<string> {
  const id = await startClip(request, idea, extra);
  await waitForClip(request, id, "still_ready");
  return id;
}

export async function animate(request: APIRequestContext, id: string) {
  const res = await request.post(`/api/video/clips/${id}/animate`);
  expect(res.status(), await res.text()).toBe(202);
}

export async function regenerate(request: APIRequestContext, id: string) {
  const res = await request.post(`/api/video/clips/${id}/regenerate`);
  expect(res.status(), await res.text()).toBe(202);
}

/** A refusal: the status, and the `code` the body names (`state` or `cap`). */
export async function expectRefused(res: APIResponse, status: 409 | 429, code: "state" | "cap") {
  expect(res.status(), await res.text()).toBe(status);
  const body = (await res.json()) as { error?: unknown; code?: unknown };
  expect(body.error).toBeTruthy();
  expect(body.code).toBe(code);
}

export async function fetchBytes(request: APIRequestContext, url: string | null): Promise<Buffer> {
  if (!url) throw new Error("The clip has no URL for this file");
  const res = await request.get(url);
  expect(res.status(), url).toBe(200);
  return res.body();
}

export function expectCost(cost: ClipCost, parts: { text: number; image: number; video: number }) {
  expect(cost.text).toBeCloseTo(parts.text, USD);
  expect(cost.image).toBeCloseTo(parts.image, USD);
  expect(cost.video).toBeCloseTo(parts.video, USD);
  expect(cost.total).toBeCloseTo(parts.text + parts.image + parts.video, USD);
}

// --- Test-only routes (§7.1) ---

export async function inspectClip(request: APIRequestContext, id: string): Promise<ClipInspection> {
  const res = await request.get(`/api/test/video/clips/${id}`);
  expect(res.status()).toBe(200);
  return (await res.json()) as ClipInspection;
}

export async function addSpend(request: APIRequestContext, usd: number, hoursAgo = 0) {
  const res = await request.post("/api/test/video/spend", { data: { usd, hoursAgo } });
  expect(res.status(), await res.text()).toBe(200);
}

/** Add whatever spend brings the last 24 hours to `target` dollars. */
export async function bringSpentTo(request: APIRequestContext, target: number) {
  const now = await spent(request);
  if (target <= now) throw new Error(`Spent is already ${now}, which is not below ${target}`);
  await addSpend(request, target - now);
  expect(await spent(request)).toBeCloseTo(target, USD);
}

// --- Models (§7.2) ---

export async function getVideoModels(request: APIRequestContext): Promise<VideoModels> {
  const res = await request.get("/api/video/models");
  expect(res.status()).toBe(200);
  return (await res.json()) as VideoModels;
}

export async function setVideoModel(
  request: APIRequestContext,
  role: "image" | "video",
  model: string | null,
): Promise<VideoModels> {
  const res = await request.post("/api/video/models", { data: { role, model } });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as VideoModels;
}

export function optionFor(role: RoleModels, id: string): ModelOption {
  const found = role.options.find((o) => o.id === id);
  if (!found) throw new Error(`No model ${id} in the list`);
  return found;
}

// --- The Video page (§7.3) ---

const CLIP_URL = /\/video\/([0-9a-f-]{36})$/;

export async function openVideo(page: Page) {
  await page.goto("/");
  await page.getByTestId("video-link").click();
  await expect(page).toHaveURL(/\/video$/);
}

export function clipIdFromUrl(page: Page): string {
  const id = page.url().match(CLIP_URL)?.[1];
  if (!id) throw new Error(`No clip id in ${page.url()}`);
  return id;
}

/** Fill the form on /video and submit it. Returns the id of the clip the page opens. */
export async function submitIdea(
  page: Page,
  idea: string,
  options: { shape?: "9x16" | "16x9" | "1x1"; preset?: keyof typeof PHRASE } = {},
): Promise<string> {
  await page.getByTestId("clip-idea").fill(idea);
  if (options.shape) await page.getByTestId(`clip-shape-${options.shape}`).check();
  if (options.preset) await page.getByTestId(`clip-preset-${options.preset}`).check();
  await page.getByTestId("clip-submit").click();
  await expect(page).toHaveURL(CLIP_URL);
  return clipIdFromUrl(page);
}

export async function waitForClipView(page: Page, status: ClipStatus, timeout = 10_000) {
  await expect(page.getByTestId("clip-view")).toHaveAttribute("data-status", status, { timeout });
}

export const modelRow = (page: Page, role: "image" | "video") =>
  page.locator(`[data-testid="video-model"][data-role="${role}"]`);

export const modelOption = (page: Page, id: string) =>
  page.locator(`[data-testid="video-model-option"][data-model-id="${id}"]`);

/** A numeric data attribute, compared as dollars. A missing attribute never matches. */
export async function expectNumAttr(locator: Locator, name: string, value: number) {
  await expect
    .poll(
      async () => {
        const raw = await locator.getAttribute(name);
        return raw === null || raw.trim() === "" ? Number.NaN : Number(raw);
      },
      { timeout: 10_000 },
    )
    .toBeCloseTo(value, USD);
}

export async function expectGoneOrDisabled(locator: Locator) {
  await expect
    .poll(
      async () => (await locator.count()) === 0 || (await locator.isDisabled({ timeout: 1_000 }).catch(() => true)),
      { timeout: 5_000 },
    )
    .toBe(true);
}

export async function expectImageLoaded(image: Locator) {
  await expect
    .poll(() => image.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0))
    .toBe(true);
}

/** A PNG of the given size, drawn by the browser so it is certain to be a valid picture. */
export async function makePng(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ({ w, h }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No 2d context");
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, "#1e3a8a");
      gradient.addColorStop(1, "#f59e0b");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
      return canvas.toDataURL("image/png").split(",")[1] ?? "";
    },
    { w: width, h: height },
  );
  return Buffer.from(base64, "base64");
}
