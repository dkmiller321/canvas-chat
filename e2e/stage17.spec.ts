import { expect, test } from "@playwright/test";
import {
  GROUP_IDS,
  MOCK_CALL_COST,
  caseCount,
  caseId,
  getResults,
  getRun,
  getSuite,
  k,
  startRun,
  summaryFor,
  waitForStatus,
  type Result,
} from "./eval-helpers";
import { createDiagram, createDocument, getArtifact, resetDb } from "./helpers";

test.beforeEach(resetDb);

test("E2E-53 @stage17 the suite", async ({ request }) => {
  const suite = await getSuite(request);
  expect(Number.isInteger(suite.version) && suite.version > 0).toBe(true);
  expect(suite.groups.map((g) => g.id)).toEqual(GROUP_IDS);

  for (const group of suite.groups) expect(group.cases.length, group.id).toBeGreaterThanOrEqual(3);
  expect(caseCount(suite)).toBeGreaterThanOrEqual(30);

  const cases = suite.groups.flatMap((g) => g.cases);
  expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  for (const c of cases) expect(c.request.trim(), c.id).not.toBe("");

  for (const group of suite.groups) {
    expect(group.role, group.id).toBe(["quick-actions", "title"].includes(group.id) ? "task" : "main");
  }
});

test("E2E-54 @stage17 a clean run is sandboxed", async ({ page, request }) => {
  const docId = await createDocument(page);
  const diagramId = await createDiagram(page, request, { goto: false });
  const suite = await getSuite(request);
  const attempts = caseCount(suite) * 3;

  const id = await startRun(request, { models: ["mock/alpha"] });
  const run = await waitForStatus(request, id, "done");
  expect(run.attemptsPerCase).toBe(3);
  expect(run.costCap).toBe(2);
  expect(run.progress.done).toBe(run.progress.total);

  const results = await getResults(request, id);
  expect(results).toHaveLength(attempts);
  for (const r of results) {
    expect(r.outcome, `${r.caseId} #${r.attemptNo}: ${r.failedCheck} ${r.reason}`).toBe("pass");
    expect(r.inputTokens).toBe(1000);
    expect(r.outputTokens).toBe(200);
    expect(r.cost).toBeCloseTo(MOCK_CALL_COST, 6);
  }
  const summary = run.summary.find((s) => s.model === "mock/alpha");
  expect(summary?.cost).toBeCloseTo(attempts * MOCK_CALL_COST, 6);
  expect(summary?.medianMs).toBeGreaterThan(0);

  // The user's data is untouched.
  const conversations = (await (await request.get("/api/conversations")).json()) as unknown[];
  expect(conversations).toHaveLength(1);
  expect((await getArtifact(request, docId)).currentVersion?.versionNo).toBe(1);
  expect((await getArtifact(request, diagramId)).currentVersion?.versionNo).toBe(1);
});

test("E2E-55 @stage17 scripted failures", async ({ request }) => {
  const suite = await getSuite(request);
  const id = await startRun(request, { models: ["mock/alpha", "mock/beta"], attemptsPerCase: 2 });
  const run = await waitForStatus(request, id, "done");
  const results = await getResults(request, id);

  for (const r of results.filter((x) => x.model === "mock/alpha")) expect(r.outcome, r.caseId).toBe("pass");

  const beta = results.filter((r) => r.model === "mock/beta");
  const of = (group: string, nth: number) => {
    const found = beta.filter((r) => r.caseId === caseId(suite, group, nth));
    expect(found, `${group} case ${nth}`).toHaveLength(2);
    return found;
  };
  const scripted = new Set<Result>();
  const expectAll = (rows: Result[], check: (r: Result) => void) => {
    for (const r of rows) {
      check(r);
      scripted.add(r);
    }
  };

  expectAll(of("edit-document", 1), (r) => {
    expect(r.outcome).toBe("pass");
    expect(r.firstTry).toBe(false);
  });
  expectAll(of("edit-document", 2), (r) => {
    expect(r.outcome).toBe("fail");
    expect(r.failedCheck).toBe("edit-applies");
    expect(JSON.stringify(r.transcript)).toContain("TEXT THAT DOES NOT EXIST");
  });
  expectAll(of("create-diagram", 1), (r) => {
    expect(r.outcome).toBe("fail");
    expect(r.failedCheck).toBe("diagram-valid");
  });
  expectAll(of("edit-selected-shapes", 1), (r) => {
    expect(r.outcome).toBe("fail");
    expect(r.failedCheck).toBe("inside-selection");
    expect(JSON.stringify(r.transcript)).toContain("preset");
  });
  expectAll(of("chat-answer", 1), (r) => {
    expect(r.outcome).toBe("fail");
    expect(r.failedCheck).toBe("no-tool-call");
  });
  expectAll(of("title", 1), (r) => {
    expect(r.outcome).toBe("not_run");
    expect(r.reason ?? "").toContain("rate limit");
  });

  for (const r of beta.filter((x) => !scripted.has(x))) {
    expect(r.outcome, `${r.caseId}: ${r.failedCheck} ${r.reason}`).toBe("pass");
    expect(r.firstTry, r.caseId).toBe(true);
  }

  const kEdit = k(suite, "edit-document");
  expect(summaryFor(run, "mock/beta", "edit-document")).toMatchObject({
    passed: 2 * (kEdit - 1),
    failed: 2,
    notRun: 0,
    firstTry: 2 * (kEdit - 2),
  });
  expect(summaryFor(run, "mock/beta", "title")).toMatchObject({
    passed: 2 * (k(suite, "title") - 1),
    failed: 0,
    notRun: 2,
  });
});

test("E2E-56 @stage17 models and estimate", async ({ request }) => {
  const suite = await getSuite(request);
  const model = async (id: string) => request.get(`/api/evals/models?id=${encodeURIComponent(id)}`);

  const alpha = await model("mock/alpha");
  expect(alpha.status()).toBe(200);
  expect(await alpha.json()).toMatchObject({ id: "mock/alpha", allowed: true, supportsTools: true });
  expect(((await alpha.json()) as { price: unknown }).price).not.toBeNull();
  expect(await (await model("mock/gamma")).json()).toMatchObject({ allowed: false, supportsTools: true });
  expect(await (await model("mock/no-tools")).json()).toMatchObject({ supportsTools: false });
  expect((await model("mock/missing")).status()).toBe(404);

  const estimate = await request.post("/api/evals/estimate", {
    data: { models: ["mock/alpha", "mock/gamma"], groups: ["title", "chat-answer"], attemptsPerCase: 2 },
  });
  expect(estimate.status()).toBe(200);
  const { models } = (await estimate.json()) as { models: { id: string; calls: number; cost: number | null }[] };
  expect(models.map((m) => m.id)).toEqual(["mock/alpha", "mock/gamma"]);
  for (const m of models) {
    expect(m.calls).toBe((k(suite, "title") + k(suite, "chat-answer")) * 2);
    expect(m.cost).toBeGreaterThan(0);
  }

  const refused = [
    { models: ["mock/no-tools"] },
    { models: ["mock/missing"] },
    { models: ["mock/alpha", "mock/beta", "mock/gamma", "mock/delta", "mock/alpha"] },
    { models: ["mock/alpha", "mock/alpha"] },
    { models: ["mock/alpha"], attemptsPerCase: 0 },
    { models: ["mock/alpha"], attemptsPerCase: 11 },
    { models: ["mock/alpha"], groups: ["no-such-group"] },
    { models: ["mock/alpha"], costCap: 0.01 },
  ];
  for (const body of refused) {
    const res = await request.post("/api/evals/runs", { data: body });
    expect(res.status(), JSON.stringify(body)).toBe(400);
    expect(((await res.json()) as { error?: unknown }).error, JSON.stringify(body)).toBeTruthy();
  }
  expect(await (await request.get("/api/evals/runs")).json()).toEqual([]);
});

test("E2E-57 @stage17 spending cap", async ({ request }) => {
  const suite = await getSuite(request);
  const id = await startRun(request, { models: ["mock/gamma"] });
  const run = await waitForStatus(request, id, "capped");

  const cost = run.summary.find((s) => s.model === "mock/gamma")?.cost ?? 0;
  expect(cost).toBeGreaterThanOrEqual(2);
  expect(cost).toBeLessThanOrEqual(2.75 + 1e-9);

  const results = await getResults(request, id);
  expect(results).toHaveLength(caseCount(suite) * 3);
  const passed = results.filter((r) => r.outcome === "pass");
  expect(passed.length).toBeGreaterThanOrEqual(8);
  expect(passed.length).toBeLessThanOrEqual(11);
  for (const r of results.filter((x) => x.outcome !== "pass")) {
    expect(r.outcome).toBe("not_run");
    expect(r.reason ?? "").toContain("cap");
  }
});

test("E2E-58 @stage17 cancel, and one run at a time", async ({ request }) => {
  const suite = await getSuite(request);
  const body = { models: ["mock/gamma"], attemptsPerCase: 1, costCap: 50 };
  const id = await startRun(request, body);

  expect((await request.post("/api/evals/runs", { data: body })).status()).toBe(409);

  await expect
    .poll(async () => (await getRun(request, id)).progress.done, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  expect((await request.post(`/api/evals/runs/${id}/cancel`)).status()).toBe(200);
  const run = await waitForStatus(request, id, "cancelled", 5_000);
  expect(run.progress.total).toBe(caseCount(suite));

  const results = await getResults(request, id);
  expect(results.filter((r) => r.outcome === "pass").length).toBeGreaterThanOrEqual(1);
  for (const r of results.filter((x) => x.outcome !== "pass")) {
    expect(r.outcome).toBe("not_run");
    expect(r.reason ?? "").toContain("cancel");
  }

  await startRun(request, body);
});
