import { expect, test, type Page } from "@playwright/test";
import { artifactIdOfCard, getArtifact, sceneLabels, send } from "./helpers";
import { animate, fetchBytes, startClip, videoStatus, waitForClip } from "./video-helpers";
import { ok, type Usage } from "./usage-helpers";
import { addFeature, addProject, stageOf, type Board } from "./workflow-helpers";

// Real model, manual only: needs RUN_SMOKE=1 and OPENROUTER_API_KEY. No database reset between steps.
test.skip(
  process.env.RUN_SMOKE !== "1" || !process.env.OPENROUTER_API_KEY,
  "Set RUN_SMOKE=1 and OPENROUTER_API_KEY to run the real-model smoke suite",
);
test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.goto("/");
});

test.afterAll(async () => {
  await page.close();
});

test("SMOKE-1 @smoke chat", async () => {
  await send(page, "Reply with exactly one word: pong");
  await expect(page.getByTestId("message-assistant").last()).toHaveText(/pong/i, { timeout: 30_000 });
  await expect(page.getByTestId("stop-button")).toBeHidden({ timeout: 30_000 });
});

test("SMOKE-2 @smoke document", async () => {
  await send(page, 'Create a short document titled "Smoke Test" with two headings.');
  await expect(page.getByTestId("canvas-panel")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("doc-title")).toContainText("Smoke Test", { timeout: 60_000 });
  await expect(page.getByTestId("stop-button")).toBeHidden({ timeout: 60_000 });
});

test("SMOKE-3 @smoke edit", async ({ request }) => {
  const id = await artifactIdOfCard(page, "Smoke Test");
  await send(page, 'In the document, change the first heading to "Changed Heading".');
  await expect(page.getByTestId("doc-editor")).toContainText("Changed Heading", { timeout: 60_000 });
  await expect
    .poll(async () => (await getArtifact(request, id)).currentVersion?.versionNo, { timeout: 60_000 })
    .toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("stop-button")).toBeHidden({ timeout: 60_000 });
});

test("SMOKE-4 @smoke diagram", async ({ request }) => {
  await send(page, "Draw a flowchart with three boxes: Start, Process, End.");
  await expect(page.getByTestId("diagram-editor")).toBeVisible({ timeout: 60_000 });
  const cards = page.getByTestId("artifact-card");
  const id = await cards.last().getAttribute("data-artifact-id");
  if (!id) throw new Error("no artifact id");
  await expect
    .poll(async () => sceneLabels((await getArtifact(request, id)).currentVersion?.content ?? '{"elements":[]}'), {
      timeout: 60_000,
    })
    .toEqual(expect.arrayContaining(["Start", "Process", "End"]));
});

test("SMOKE-5 @smoke eval run", async ({ request }) => {
  test.setTimeout(150_000);
  const { taskModel } = (await (await request.get("/api/settings")).json()) as { taskModel: string };
  const suite = (await (await request.get("/api/evals/suite")).json()) as {
    groups: { id: string; cases: unknown[] }[];
  };
  const titleCases = suite.groups.find((g) => g.id === "title")?.cases.length ?? 0;

  const started = await request.post("/api/evals/runs", {
    data: { models: [taskModel], groups: ["title"], attemptsPerCase: 1 },
  });
  expect(started.status(), await started.text()).toBe(201);
  const { id } = (await started.json()) as { id: string };

  await expect
    .poll(async () => ((await (await request.get(`/api/evals/runs/${id}`)).json()) as { status: string }).status, {
      timeout: 120_000,
    })
    .toBe("done");

  const run = (await (await request.get(`/api/evals/runs/${id}`)).json()) as { summary: { cost: number }[] };
  const results = (await (await request.get(`/api/evals/runs/${id}/results`)).json()) as { outcome: string }[];
  expect(results).toHaveLength(titleCases);
  for (const r of results) expect(["pass", "fail", "not_run"]).toContain(r.outcome);
  expect(results.some((r) => r.outcome === "pass")).toBe(true);
  expect(run.summary[0]?.cost).toBeGreaterThanOrEqual(0);
});

test("SMOKE-6 @smoke one real clip", async ({ request }) => {
  // A real clip costs real money, so it needs its own switch as well as RUN_SMOKE.
  test.skip(process.env.RUN_VIDEO_SMOKE !== "1", "Set RUN_VIDEO_SMOKE=1 to make one real clip");
  test.setTimeout(25 * 60_000);

  expect((await videoStatus(request)).ready).toBe(true);
  const id = await startClip(request, "a paper boat drifting on a pond at sunrise", { aspectRatio: "16:9" });

  const ready = await waitForClip(request, id, "still_ready", 90_000);
  expect((await fetchBytes(request, ready.stillUrl)).length).toBeGreaterThan(0);

  await animate(request, id);
  const done = await waitForClip(request, id, "video_ready", 22 * 60_000);
  const video = await fetchBytes(request, done.videoUrl);
  expect(video.length).toBeGreaterThan(0);
  expect(video.subarray(4, 8).toString("latin1")).toBe("ftyp");
  expect(done.cost.total).toBeGreaterThan(0);
  expect(done.cost.total).toBeLessThanOrEqual(0.7);
});

test("SMOKE-7 @smoke the real key's usage", async ({ request }) => {
  // It only reads the account, so it costs nothing.
  const res = await request.get("/api/usage");
  expect(res.status()).toBe(200);
  const text = await res.text();
  const usage = JSON.parse(text) as Usage;

  const key = ok(usage.key);
  expect(key.label.trim()).not.toBe("");
  for (const amount of Object.values(key.spend)) expect(amount).toBeGreaterThanOrEqual(0);

  const managerKey = process.env.OPENROUTER_MANAGER_KEY ?? "";
  if (managerKey) {
    const balance = ok(usage.balance);
    expect(balance.remaining).toBeCloseTo(balance.bought - balance.used, 2);
    expect(ok(usage.activity).days).toHaveLength(30);
    expect(text).not.toContain(managerKey);
  } else {
    expect(usage.balance).toEqual({ status: "setup" });
    expect(usage.activity).toEqual({ status: "setup" });
  }
  expect(text).not.toContain(process.env.OPENROUTER_API_KEY);
});

test("SMOKE-8 @smoke a real repository's board", async ({ request }) => {
  // It only reads GitHub, so it costs nothing.
  const repo = process.env.SMOKE_GITHUB_REPO || "dkmiller321/canvas-chat";
  const project = await addProject(request, { name: "Smoke", repo, key: `smoke-${Date.now().toString(36)}` });
  try {
    await addFeature(request, project.id, {
      key: "smoke",
      specPath: "docs/PRD.md",
      specMarker: "## Addendum A",
      testPaths: ["e2e"],
      codePaths: ["src"],
      branch: "smoke-no-such-branch",
    });
    const res = await request.get(`/api/workflow/projects/${project.id}/board`);
    expect(res.status()).toBe(200);
    const text = await res.text();
    const board = JSON.parse(text) as Board;

    const token = process.env.GITHUB_TOKEN ?? "";
    if (token) {
      expect(board.github.status).toBe("ok");
      expect(board.project.defaultBranch).toBeTruthy();
      for (const n of [1, 2]) {
        const stage = stageOf(board, "smoke", n);
        expect(stage.state, `stage ${n}: ${stage.detail}`).toBe("verified");
        expect(stage.evidence?.url.startsWith("https://github.com/")).toBe(true);
      }
      expect(stageOf(board, "smoke", 4).state).toBe("not_started");
      expect(text).not.toContain(token);
    } else {
      expect(board.github).toEqual({ status: "setup" });
      expect(board.features.flatMap((f) => f.stages).filter((s) => s.state === "verified")).toEqual([]);
    }
  } finally {
    await request.delete(`/api/workflow/projects/${project.id}`);
  }
});
