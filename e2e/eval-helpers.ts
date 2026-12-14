import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

/** Shapes of the eval API (docs/E2E_TESTS.md §6.2). */
export type Suite = {
  version: number;
  groups: { id: string; name: string; role: "main" | "task"; cases: { id: string; request: string }[] }[];
};
export type GroupSummary = { group: string; passed: number; failed: number; notRun: number; firstTry: number | null };
export type RunStatus = "running" | "done" | "cancelled" | "capped" | "interrupted";
export type Run = {
  id: string;
  status: RunStatus;
  suiteVersion: number;
  models: string[];
  groups: string[];
  attemptsPerCase: number;
  costCap: number;
  progress: { done: number; total: number };
  summary: { model: string; cost: number; medianMs: number; groups: GroupSummary[] }[];
};
export type Result = {
  model: string;
  group: string;
  caseId: string;
  attemptNo: number;
  outcome: "pass" | "fail" | "not_run";
  failedCheck: string | null;
  reason: string | null;
  firstTry: boolean | null;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  transcript: unknown;
};
export type RunRequest = { models: string[]; groups?: string[]; attemptsPerCase?: number; costCap?: number };

export const GROUP_IDS = [
  "chat-answer",
  "create-document",
  "edit-document",
  "rewrite-selection",
  "quick-actions",
  "title",
  "create-code",
  "create-diagram",
  "edit-diagram",
  "edit-selected-shapes",
];

/** Recorded cost of one mock call in a run (§6.1). */
export const MOCK_CALL_COST = 0.002;

export async function getSuite(request: APIRequestContext): Promise<Suite> {
  const res = await request.get("/api/evals/suite");
  expect(res.status()).toBe(200);
  return (await res.json()) as Suite;
}

/** k(g): the number of cases in a group. */
export function k(suite: Suite, group: string): number {
  const found = suite.groups.find((g) => g.id === group);
  if (!found) throw new Error(`No group ${group} in the suite`);
  return found.cases.length;
}

export function caseCount(suite: Suite): number {
  return suite.groups.reduce((n, g) => n + g.cases.length, 0);
}

/** The id of the nth case (1-based) of a group, in suite order. */
export function caseId(suite: Suite, group: string, nth: number): string {
  const id = suite.groups.find((g) => g.id === group)?.cases[nth - 1]?.id;
  if (!id) throw new Error(`No case ${nth} in group ${group}`);
  return id;
}

export async function startRun(request: APIRequestContext, body: RunRequest): Promise<string> {
  const res = await request.post("/api/evals/runs", { data: body });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

export async function getRun(request: APIRequestContext, id: string): Promise<Run> {
  const res = await request.get(`/api/evals/runs/${id}`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Run;
}

export async function getResults(request: APIRequestContext, id: string): Promise<Result[]> {
  const res = await request.get(`/api/evals/runs/${id}/results`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Result[];
}

export async function waitForStatus(
  request: APIRequestContext,
  id: string,
  status: RunStatus,
  timeout = 30_000,
): Promise<Run> {
  await expect.poll(async () => (await getRun(request, id)).status, { timeout }).toBe(status);
  return getRun(request, id);
}

export function summaryFor(run: Run, model: string, group: string): GroupSummary {
  const found = run.summary.find((s) => s.model === model)?.groups.find((g) => g.group === group);
  if (!found) throw new Error(`No summary for ${model} / ${group}`);
  return found;
}

// --- The Evals page (§6.3) ---

export async function openEvals(page: Page) {
  await page.goto("/");
  await page.getByTestId("evals-link").click();
  await expect(page).toHaveURL(/\/evals$/);
}

const byModel = (page: Page, testId: string, model: string) =>
  page.locator(`[data-testid="${testId}"][data-model-id="${model}"]`);

export const modelChip = (page: Page, model: string) => byModel(page, "eval-model", model);
export const estimateFor = (page: Page, model: string) => byModel(page, "eval-estimate", model);
export const progressFor = (page: Page, model: string) => byModel(page, "eval-progress", model);
export const costFor = (page: Page, model: string) => byModel(page, "eval-model-cost", model);

export async function addModel(page: Page, model: string) {
  await page.getByTestId("eval-model-input").fill(model);
  await page.getByTestId("eval-model-add").click();
}

export async function removeModel(page: Page, model: string) {
  await modelChip(page, model).getByTestId("eval-model-remove").click();
  await expect(modelChip(page, model)).toHaveCount(0);
}

export const groupBox = (page: Page, group: string) =>
  page.locator(`[data-testid="eval-group"][data-group-id="${group}"]`);

/** Leave only these groups ticked. */
export async function onlyGroups(page: Page, keep: string[]) {
  for (const id of GROUP_IDS) {
    if (keep.includes(id)) await groupBox(page, id).check();
    else await groupBox(page, id).uncheck();
  }
}

export const cell = (page: Page, model: string, group: string) =>
  page.locator(`[data-testid="eval-cell"][data-model-id="${model}"][data-group-id="${group}"]`);

export async function numAttr(locator: Locator, name: string): Promise<number> {
  const value = await locator.getAttribute(name);
  if (value === null) throw new Error(`Missing ${name}`);
  return Number(value);
}

/** The sum of a numeric data attribute over every result cell. */
export async function sumCells(page: Page, name: string): Promise<number> {
  const values = await page
    .getByTestId("eval-cell")
    .evaluateAll((els, attr) => els.map((e) => Number(e.getAttribute(attr))), name);
  return values.reduce((a, b) => a + b, 0);
}

export async function waitForPageStatus(page: Page, status: RunStatus, timeout = 30_000) {
  await expect(page.getByTestId("eval-status")).toHaveAttribute("data-status", status, { timeout });
}
