import { expect, test, type Page } from "@playwright/test";
import {
  GROUP_IDS,
  MOCK_CALL_COST,
  addModel,
  caseCount,
  cell,
  costFor,
  estimateFor,
  getSuite,
  groupBox,
  k,
  modelChip,
  numAttr,
  onlyGroups,
  openEvals,
  progressFor,
  removeModel,
  sumCells,
  waitForPageStatus,
} from "./eval-helpers";
import { resetDb } from "./helpers";

test.beforeEach(resetDb);

/** E2E-61's setup: mock/alpha and mock/beta, one attempt per case, run to the end. */
async function runAlphaAndBeta(page: Page) {
  await openEvals(page);
  await addModel(page, "mock/beta");
  await expect(modelChip(page, "mock/beta")).toBeVisible();
  await page.getByTestId("eval-attempts").fill("1");
  await page.getByTestId("eval-run").click();
}

test("E2E-59 @stage18 page defaults", async ({ page, request }) => {
  const suite = await getSuite(request);
  await openEvals(page);

  await expect(page.getByTestId("eval-model")).toHaveCount(1);
  await expect(modelChip(page, "mock/alpha")).toBeVisible();
  await expect(page.getByTestId("eval-group")).toHaveCount(10);
  for (const id of GROUP_IDS) await expect(groupBox(page, id)).toBeChecked();
  await expect(page.getByTestId("eval-attempts")).toHaveValue("3");
  await expect(page.getByTestId("eval-cap")).toHaveValue("2");

  const estimate = estimateFor(page, "mock/alpha");
  await expect(estimate).toHaveAttribute("data-calls", String(caseCount(suite) * 3));
  await expect(estimate).toContainText("$");
  await expect(page.getByTestId("eval-limit-note")).toContainText(/sequence/i);
  await expect(page.getByTestId("eval-run")).toBeEnabled();

  await groupBox(page, "title").uncheck();
  await expect(estimate).toHaveAttribute("data-calls", String((caseCount(suite) - k(suite, "title")) * 3));
});

test("E2E-60 @stage18 add models", async ({ page }) => {
  await openEvals(page);

  await addModel(page, "mock/missing");
  await expect(page.getByTestId("eval-model-error")).toBeVisible();
  await expect(page.getByTestId("eval-model")).toHaveCount(1);

  await addModel(page, "mock/no-tools");
  await expect(page.getByTestId("eval-model-error")).toContainText(/tool/i);
  await expect(page.getByTestId("eval-model")).toHaveCount(1);

  await addModel(page, "mock/gamma");
  await expect(page.getByTestId("eval-model")).toHaveCount(2);
  await expect(page.getByTestId("eval-estimate")).toHaveCount(2);
  await expect(page.getByTestId("eval-model-error")).toBeHidden();

  await addModel(page, "mock/beta");
  await expect(page.getByTestId("eval-model")).toHaveCount(3);
  await addModel(page, "mock/delta");
  await expect(page.getByTestId("eval-model")).toHaveCount(4);
  await expect(page.getByTestId("eval-model-add")).toBeDisabled();

  await removeModel(page, "mock/gamma");
  await expect(page.getByTestId("eval-model")).toHaveCount(3);
  await page.getByTestId("eval-model-input").fill("mock/gamma");
  await expect(page.getByTestId("eval-model-add")).toBeEnabled();
});

test("E2E-61 @stage18 run and compare", async ({ page, request }) => {
  const suite = await getSuite(request);
  await runAlphaAndBeta(page);

  await waitForPageStatus(page, "running", 5_000);
  await expect(progressFor(page, "mock/alpha")).toBeVisible();
  await expect(progressFor(page, "mock/beta")).toBeVisible();

  await waitForPageStatus(page, "done");
  for (const model of ["mock/alpha", "mock/beta"]) {
    const progress = progressFor(page, model);
    expect(await numAttr(progress, "data-done")).toBe(await numAttr(progress, "data-total"));
  }

  await expect(page.getByTestId("eval-results")).toBeVisible();
  for (const id of GROUP_IDS) {
    const alpha = cell(page, "mock/alpha", id);
    await expect(alpha).toHaveAttribute("data-passed", String(k(suite, id)));
    await expect(alpha).toHaveAttribute("data-failed", "0");
    await expect(alpha).toHaveAttribute("data-not-run", "0");
  }

  const edit = cell(page, "mock/beta", "edit-document");
  await expect(edit).toHaveAttribute("data-passed", String(k(suite, "edit-document") - 1));
  await expect(edit).toHaveAttribute("data-failed", "1");
  await expect(edit).toHaveAttribute("data-first-try", String(k(suite, "edit-document") - 2));
  for (const id of ["create-diagram", "edit-selected-shapes", "chat-answer"]) {
    await expect(cell(page, "mock/beta", id)).toHaveAttribute("data-failed", "1");
  }
  const title = cell(page, "mock/beta", "title");
  await expect(title).toHaveAttribute("data-passed", String(k(suite, "title") - 1));
  await expect(title).toHaveAttribute("data-failed", "0");
  await expect(title).toHaveAttribute("data-not-run", "1");
  for (const id of ["create-document", "rewrite-selection", "quick-actions", "create-code", "edit-diagram"]) {
    await expect(cell(page, "mock/beta", id)).toHaveAttribute("data-failed", "0");
    await expect(cell(page, "mock/beta", id)).toHaveAttribute("data-not-run", "0");
  }

  expect(await numAttr(costFor(page, "mock/alpha"), "data-cost")).toBeCloseTo(caseCount(suite) * MOCK_CALL_COST, 6);
  await expect(page.locator('[data-testid="eval-model-time"][data-model-id="mock/alpha"]')).not.toBeEmpty();
  await expect(page.locator('[data-testid="eval-compare"][data-model-id="mock/beta"]')).toContainText("fewer");
  await expect(page.locator('[data-testid="eval-compare"][data-model-id="mock/alpha"]')).toHaveCount(0);
});

test("E2E-62 @stage18 attempt detail", async ({ page, request }) => {
  const suite = await getSuite(request);
  await runAlphaAndBeta(page);
  await waitForPageStatus(page, "done");
  const attempts = page.getByTestId("eval-attempt");

  await cell(page, "mock/beta", "edit-selected-shapes").click();
  await expect(attempts).toHaveCount(k(suite, "edit-selected-shapes"));
  const failed = page.locator('[data-testid="eval-attempt"][data-outcome="fail"]');
  await expect(failed).toHaveCount(1);
  await failed.click();
  await expect(page.getByTestId("eval-attempt-detail")).toBeVisible();
  await expect(page.getByTestId("eval-failed-check")).toHaveAttribute("data-check", "inside-selection");
  await expect(page.getByTestId("eval-transcript")).toContainText("update_diagram");
  await expect(page.getByTestId("eval-transcript")).toContainText("preset");

  await cell(page, "mock/beta", "title").click();
  const notRun = page.locator('[data-testid="eval-attempt"][data-outcome="not_run"]');
  await expect(notRun).toHaveCount(1);
  await notRun.click();
  await expect(page.getByTestId("eval-attempt-detail")).toContainText(/rate limit/i);

  await cell(page, "mock/beta", "edit-document").click();
  const retried = page.locator('[data-testid="eval-attempt"][data-outcome="pass"][data-first-try="false"]');
  await expect(retried).toHaveCount(1);
  await retried.click();
  await expect(page.getByTestId("eval-transcript")).toContainText("TEXT THAT DOES NOT EXIST");
});

test("E2E-63 @stage18 cancel, and leaving the page", async ({ page }) => {
  await openEvals(page);
  await removeModel(page, "mock/alpha");
  await addModel(page, "mock/gamma");
  await page.getByTestId("eval-attempts").fill("2");
  await page.getByTestId("eval-cap").fill("50");
  await page.getByTestId("eval-run").click();

  const progress = progressFor(page, "mock/gamma");
  await expect.poll(() => numAttr(progress, "data-done"), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  const noted = await numAttr(progress, "data-done");

  await page.getByTestId("new-chat").click();
  await page.waitForTimeout(2000);
  await page.getByTestId("evals-link").click();
  await waitForPageStatus(page, "running", 5_000);
  expect(await numAttr(progressFor(page, "mock/gamma"), "data-done")).toBeGreaterThan(noted);

  await page.getByTestId("eval-cancel").click();
  await waitForPageStatus(page, "cancelled", 5_000);
  await expect(page.getByTestId("eval-results")).toBeVisible();
  expect(await sumCells(page, "data-passed")).toBeGreaterThanOrEqual(1);
  expect(await sumCells(page, "data-not-run")).toBeGreaterThan(0);
  await expect(page.getByTestId("eval-run")).toBeEnabled();
});

test("E2E-64 @stage18 spending cap", async ({ page }) => {
  await openEvals(page);
  await removeModel(page, "mock/alpha");
  await addModel(page, "mock/gamma");

  await page.getByTestId("eval-cap").fill("0.01");
  await expect(page.getByTestId("eval-cap-warning")).toBeVisible();
  await expect(page.getByTestId("eval-run")).toBeDisabled();

  await page.getByTestId("eval-cap").fill("2");
  await expect(page.getByTestId("eval-cap-warning")).toBeHidden();
  await expect(page.getByTestId("eval-run")).toBeEnabled();

  await page.getByTestId("eval-run").click();
  await waitForPageStatus(page, "capped");
  const cost = await numAttr(costFor(page, "mock/gamma"), "data-cost");
  expect(cost).toBeGreaterThanOrEqual(2);
  expect(cost).toBeLessThanOrEqual(2.75 + 1e-9);
  expect(await sumCells(page, "data-not-run")).toBeGreaterThan(0);
});

test("E2E-65 @stage18 adopt a model", async ({ page, request }) => {
  await openEvals(page);
  await removeModel(page, "mock/alpha");
  await addModel(page, "mock/beta");
  await addModel(page, "mock/gamma");
  await expect(page.getByTestId("eval-model")).toHaveCount(2);
  await onlyGroups(page, ["title"]);
  await page.getByTestId("eval-attempts").fill("1");
  await page.getByTestId("eval-cap").fill("50");
  await page.getByTestId("eval-run").click();
  await waitForPageStatus(page, "done");

  const groupsShown = await page
    .getByTestId("eval-cell")
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-group-id")))]);
  expect(groupsShown).toEqual(["title"]);

  const settings = async () =>
    (await (await request.get("/api/settings")).json()) as { defaultModel: string; taskModel: string };
  const setDefault = page.locator('[data-testid="eval-set-default"][data-model-id="mock/beta"]');
  await setDefault.click();
  await expect.poll(async () => (await settings()).defaultModel).toBe("mock/beta");
  await page.goto("/");
  await expect(page.getByTestId("model-picker")).toHaveValue("mock/beta");

  await page.getByTestId("evals-link").click();
  await waitForPageStatus(page, "done");
  await page.locator('[data-testid="eval-set-task"][data-model-id="mock/beta"]').click();
  await expect.poll(async () => (await settings()).taskModel).toBe("mock/beta");

  await expect(page.locator('[data-testid="eval-set-default"][data-model-id="mock/gamma"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="eval-set-task"][data-model-id="mock/gamma"]')).toHaveCount(0);
  const hint = page.locator('[data-testid="eval-env-hint"][data-model-id="mock/gamma"]');
  await expect(hint).toContainText("ALLOWED_MODELS=");
  await expect(hint).toContainText("mock/gamma");
});

test("E2E-66 @stage18 run history", async ({ page, request }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await openEvals(page);
  await onlyGroups(page, ["title"]);
  await page.getByTestId("eval-attempts").fill("1");
  await page.getByTestId("eval-run").click();
  await waitForPageStatus(page, "done");

  await removeModel(page, "mock/alpha");
  await addModel(page, "mock/beta");
  await expect(modelChip(page, "mock/beta")).toBeVisible();
  await page.getByTestId("eval-run").click();
  const items = page.getByTestId("eval-history-item");
  await expect(items).toHaveCount(2, { timeout: 30_000 });
  await waitForPageStatus(page, "done");

  const runs = (await (await request.get("/api/evals/runs")).json()) as { id: string; models: string[] }[];
  expect(runs.map((r) => r.models)).toEqual([["mock/beta"], ["mock/alpha"]]);
  await expect(items.first()).toHaveAttribute("data-run-id", runs[0]?.id ?? "");
  const older = page.locator(`[data-testid="eval-history-item"][data-run-id="${runs[1]?.id}"]`);

  await older.click();
  await expect(page.getByTestId("eval-cell").first()).toBeVisible();
  const models = await page
    .getByTestId("eval-cell")
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-model-id")))]);
  expect(models).toEqual(["mock/alpha"]);

  await page.reload();
  await expect(items).toHaveCount(2);

  await older.getByTestId("eval-history-delete").click();
  await expect(items).toHaveCount(1);
  expect((await request.get(`/api/evals/runs/${runs[1]?.id}`)).status()).toBe(404);
});
