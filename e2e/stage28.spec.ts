import { expect, test, type Page } from "@playwright/test";
import { resetDb } from "./helpers";
import { getModules, moduleById } from "./module-helpers";
import {
  STAGE_NAMES,
  TRACKED,
  addProject,
  card,
  column,
  featureOf,
  gate,
  getBoard,
  getCalls,
  pick,
  postEvent,
  refresh,
  stageRow,
  statesOn,
  track,
} from "./workflow-helpers";

test.beforeEach(resetDb);

/** A feature's card, looked for inside one stage's column. */
const inColumn = (page: Page, key: string, n: number) =>
  column(page, n).locator(`[data-testid="feature-card"][data-feature-key="${key}"]`);

const isLive = (url: string) => /\/api\/workflow\/projects\/[^/]+\/live$/.test(new URL(url).pathname);

test("E2E-105 @stage28 the page and the board", async ({ page, request }) => {
  expect(moduleById(await getModules(request), "workflow").page).toBe("/workflow");

  await page.goto("/");
  const link = page.getByTestId("workflow-link");
  await expect(link).toHaveAttribute("data-module-id", "workflow");
  await link.click();
  await expect(page).toHaveURL(/\/workflow$/);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByTestId("workflow-empty")).toBeVisible();
  await expect(page.getByTestId("board")).toHaveCount(0);

  await track(request, ["alpha", "beta", "gamma", "delta"]);
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  const columns = page.getByTestId("board-column");
  await expect(columns).toHaveCount(8);
  expect(await columns.evaluateAll((els) => els.map((el) => el.getAttribute("data-stage")))).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
  ]);
  for (const [i, name] of STAGE_NAMES.entries()) await expect(columns.nth(i)).toContainText(name);

  await expect(page.getByTestId("feature-card")).toHaveCount(4);
  const places: [string, number][] = [
    ["alpha", 8],
    ["beta", 6],
    ["gamma", 6],
    ["delta", 1],
  ];
  for (const [key, stage] of places) {
    await expect(inColumn(page, key, stage)).toHaveCount(1);
    await expect(card(page, key)).toHaveAttribute("data-stage", String(stage));
  }
  expect(await columns.evaluateAll((els) => els.map((el) => el.getAttribute("data-count")))).toEqual([
    "1",
    "0",
    "0",
    "0",
    "0",
    "2",
    "0",
    "1",
  ]);

  const gates = card(page, "beta").getByTestId("gate");
  await expect(gates).toHaveCount(8);
  expect(await gates.evaluateAll((els) => els.map((el) => el.getAttribute("data-stage")))).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
  ]);
  expect(await statesOn(gates)).toEqual([
    "verified",
    "verified",
    "verified",
    "verified",
    "verified",
    "waiting",
    "not_started",
    "verified",
  ]);
  await expect(card(page, "beta")).toHaveAttribute("data-waiting", "1");
  await expect(card(page, "beta")).toHaveAttribute("data-failed", "0");
  await expect(card(page, "gamma")).toHaveAttribute("data-failed", "3");

  await expect(page.getByTestId("github-status")).toHaveAttribute("data-status", "ok");
  const readAt = await page.getByTestId("github-read-at").getAttribute("data-time");
  const age = Date.now() - Date.parse(readAt ?? "");
  expect(age).toBeGreaterThanOrEqual(-5_000);
  expect(age).toBeLessThan(120_000);
  await expect(page.getByTestId("github-setup")).toHaveCount(0);
  await expect(page.getByTestId("github-error")).toHaveCount(0);

  await addProject(request, { name: "Elsewhere", repo: "mock/elsewhere" });
  await page.reload();
  const picker = page.getByTestId("project-picker");
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(picker).toHaveValue("tracked");
  await picker.selectOption("elsewhere");
  await expect(page).toHaveURL(/project=elsewhere/);
  await expect(page.getByTestId("github-error")).toHaveAttribute("data-code", "not_found");
  await expect(page.getByTestId("feature-card")).toHaveCount(0);
});

test("E2E-106 @stage28 an opened card", async ({ page, request }) => {
  const { project } = await track(request, ["alpha", "beta", "gamma"]);
  await page.goto("/workflow");

  await card(page, "beta").click();
  const detail = page.getByTestId("feature-detail");
  await expect(detail).toHaveAttribute("data-feature-key", "beta");
  await expect(detail.getByTestId("feature-pr")).toHaveAttribute("href", `${TRACKED}/pull/2`);

  const rows = detail.getByTestId("stage-row");
  await expect(rows).toHaveCount(8);
  expect(await statesOn(rows)).toEqual(await statesOn(card(page, "beta").getByTestId("gate")));
  await expect(stageRow(page, 6)).toContainText("Waiting on you");
  await expect(stageRow(page, 1)).toContainText("Verified");
  await expect(stageRow(page, 4)).toContainText("stage 4: beta build");

  const spec = stageRow(page, 1).getByTestId("stage-evidence");
  await expect(spec).toHaveAttribute("href", `${TRACKED}/blob/main/specs/beta.md`);
  await expect(spec).toHaveAttribute("target", "_blank");
  await expect(spec).toHaveAttribute("rel", /noopener/);
  await expect(stageRow(page, 6).getByTestId("stage-evidence")).toHaveAttribute("href", `${TRACKED}/pull/2`);
  await expect(stageRow(page, 7).getByTestId("stage-evidence")).toHaveAttribute(
    "href",
    `${TRACKED}/blob/main/docs/LESSONS.md`,
  );

  await pick(request, "moved-on");
  await refresh(page);
  await expect(stageRow(page, 6)).toHaveAttribute("data-state", "verified");
  await expect(card(page, "beta")).toHaveAttribute("data-waiting", "0");

  // By keyboard.
  await card(page, "gamma").focus();
  await page.keyboard.press("Enter");
  await expect(detail).toHaveAttribute("data-feature-key", "gamma");
  await expect(stageRow(page, 3)).toHaveAttribute("data-state", "failed");
  await expect(stageRow(page, 3)).toContainText("Failed");
  await expect(stageRow(page, 1).getByTestId("stage-evidence")).toHaveCount(0);
  await expect(rows).toHaveCount(8);
  // Every row has its sentence: the one the board gives for the stage.
  for (const stage of featureOf(await getBoard(request, project.id), "gamma").stages) {
    expect(stage.detail.trim(), `gamma stage ${stage.stage}`).not.toBe("");
    await expect(stageRow(page, stage.stage)).toContainText(stage.detail);
  }
});

test("E2E-107 @stage28 without a token, and a failed read", async ({ page, request }) => {
  const { project } = await track(request, ["alpha", "delta"]);
  await postEvent(request, project.key, { tool: "Edit", branch: "delta", path: "src/delta/a.ts" });
  await pick(request, "no-token");
  await page.goto("/workflow");

  const setup = page.getByTestId("github-setup");
  await expect(setup).toBeVisible();
  await expect(setup).toContainText("GITHUB_TOKEN");
  await expect(setup).toContainText("github.com/settings/personal-access-tokens");
  await expect(setup).toContainText("read-only");
  await expect(page.getByTestId("github-status")).toHaveAttribute("data-status", "setup");
  await expect(page.getByTestId("github-error")).toHaveCount(0);
  await expect(page.getByTestId("github-read-at")).toHaveCount(0);

  const alphaGates = card(page, "alpha").getByTestId("gate");
  await expect(alphaGates).toHaveCount(8);
  expect(await statesOn(alphaGates)).toEqual(Array<string>(8).fill("not_started"));
  await expect(inColumn(page, "delta", 4)).toHaveCount(1);
  await expect(gate(page, "delta", 4)).toHaveAttribute("data-state", "reported");
  expect((await getCalls(request)).total).toBe(0);

  await pick(request, "token-rejected");
  await refresh(page);
  const error = page.getByTestId("github-error");
  await expect(error).toBeVisible();
  await expect(error).toHaveAttribute("data-code", "token_rejected");
  await expect(setup).toHaveCount(0);
  await expect(gate(page, "delta", 4)).toHaveAttribute("data-state", "reported");
  await expect(page.getByTestId("workflow-refresh")).toBeEnabled();

  const calls = (await getCalls(request)).total;
  await page.reload();
  await expect(error).toBeVisible();
  await expect(error).toHaveAttribute("data-code", "token_rejected");
  expect((await getCalls(request)).total).toBe(calls);

  await pick(request, "default");
  await refresh(page);
  await expect(error).toHaveCount(0);
  await expect(gate(page, "alpha", 1)).toHaveAttribute("data-state", "verified");
});

test("E2E-108 @stage28 the live strip", async ({ page, request }) => {
  const { project } = await track(request, ["alpha", "delta"]);
  await page.goto("/workflow");

  const strip = page.getByTestId("live-strip");
  await expect(strip).toHaveAttribute("data-active", "false");
  await expect(strip).toContainText("No activity yet");
  await expect(page.getByTestId("board")).toBeVisible();
  const calls = (await getCalls(request)).total;

  await postEvent(request, project.key, { tool: "Edit", branch: "delta", path: "src/delta/a.ts" });
  const last = page.getByTestId("live-last");
  await expect(strip).toHaveAttribute("data-active", "true");
  await expect(last).toHaveAttribute("data-tool", "Edit");
  await expect(last).toHaveAttribute("data-stage", "4");
  await expect(last).toContainText("src/delta/a.ts");
  await expect(last).toContainText("Build");
  await expect(last).toContainText("delta");
  await expect(gate(page, "delta", 4)).toHaveAttribute("data-state", "reported");
  await expect(inColumn(page, "delta", 4)).toHaveCount(1);

  await postEvent(request, project.key, { tool: "Write", branch: "delta", path: "specs/delta.md" });
  await postEvent(request, project.key, { tool: "Bash", branch: "delta", stage: 5 });
  await expect(last).toHaveAttribute("data-tool", "Bash");
  await expect(last).toHaveAttribute("data-stage", "5");
  await page.getByTestId("live-recent-toggle").click();
  const events = page.getByTestId("live-event");
  await expect(events).toHaveCount(3);
  await expect(events.first()).toHaveAttribute("data-tool", "Bash");
  await expect(events.last()).toHaveAttribute("data-tool", "Edit");

  // The strip's read never calls GitHub.
  await page.waitForResponse((res) => isLive(res.url()));
  await page.waitForResponse((res) => isLive(res.url()));
  expect((await getCalls(request)).total).toBe(calls);

  // While the page is hidden it does not ask.
  const show = (hidden: boolean) =>
    page.evaluate((isHidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (isHidden ? "hidden" : "visible"),
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await show(true);
  let asked = 0;
  const count = (req: { url(): string }) => {
    if (isLive(req.url())) asked += 1;
  };
  page.on("request", count);
  await postEvent(request, project.key, { tool: "Edit", branch: "delta", path: "src/delta/b.ts" });
  await page.waitForTimeout(7_000);
  page.off("request", count);
  expect(asked).toBe(0);

  await show(false);
  await expect(last).toContainText("src/delta/b.ts");
});
