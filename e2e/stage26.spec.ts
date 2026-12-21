import { expect, test, type APIRequestContext } from "@playwright/test";
import { createDocument, getArtifact, resetDb } from "./helpers";
import { getModules, moduleById } from "./module-helpers";
import {
  STAGE_NAMES,
  addFeature,
  addProject,
  featureOf,
  getBoard,
  listEvents,
  listProjects,
  logMiss,
  postEvent,
  stageOf,
  statesOf,
  type Board,
  type Feature,
  type Project,
} from "./workflow-helpers";

// Stage 26 has no page and no GitHub: these scenarios use the API only, and track a
// repository the fake GitHub of stage 27 does not have (docs/E2E_TESTS.md §9.1).
test.beforeEach(resetDb);

const ELSEWHERE = { name: "Elsewhere", repo: "mock/elsewhere" };

const refused = async (request: APIRequestContext, url: string, body: unknown, why: string) => {
  const res = await request.post(url, { data: body });
  expect(res.status(), why).toBe(400);
  const { error } = (await res.json()) as { error?: string };
  expect(error?.trim(), why).toBeTruthy();
};

test("E2E-97 @stage26 projects and features", async ({ request }) => {
  const workflow = moduleById(await getModules(request), "workflow");
  expect(workflow).toMatchObject({ switchable: true, enabled: true, tools: [], artifactKinds: [] });

  expect(await listProjects(request)).toEqual([]);

  const project = await addProject(request, ELSEWHERE);
  expect(project).toMatchObject({
    key: "elsewhere",
    name: "Elsewhere",
    repo: "mock/elsewhere",
    instructionFile: "CLAUDE.md",
    ciWorkflow: ".github/workflows/ci.yml",
    upkeepWorkflow: null,
    lessonsFile: null,
  });

  const projects = "/api/workflow/projects";
  await refused(request, projects, { repo: "mock/elsewhere" }, "no name");
  await refused(request, projects, { name: "X", repo: "not a repo" }, "not a repo");
  await refused(request, projects, { name: "X", repo: "https://github.com/mock/elsewhere" }, "a URL");
  await refused(request, projects, { name: "X", repo: "mock/other", key: "Has Spaces" }, "a bad key");

  const again = await request.post(projects, { data: ELSEWHERE });
  expect(again.status()).toBe(409);
  expect(await again.json()).toMatchObject({ code: "exists" });
  expect(await listProjects(request)).toHaveLength(1);

  const features = `/api/workflow/projects/${project.id}/features`;
  const csv = await addFeature(request, project.id, { key: "csv-export" });
  expect(csv).toMatchObject({
    key: "csv-export",
    title: "csv-export",
    specPath: "specs/csv-export.md",
    specMarker: null,
    testPaths: ["tests/csv-export"],
    codePaths: ["src/csv-export"],
    branch: "csv-export",
  });

  const own = {
    key: "v1.6-workflow",
    title: "Workflow tracker",
    specPath: "docs/PRD.md",
    specMarker: "## Addendum F",
    testPaths: ["e2e/stage26.spec.ts", "e2e/workflow-helpers.ts"],
    codePaths: ["src/modules/workflow", "src/app/api/workflow"],
    branch: "v1.6-workflow",
  };
  expect(await addFeature(request, project.id, own)).toMatchObject(own);

  await refused(request, features, { key: "Bad Key" }, "a bad key");
  await refused(request, features, { key: "many", testPaths: ["a", "b", "c", "d", "e", "f"] }, "six test paths");
  for (const specPath of ["/etc/passwd", "../secrets.md", "C:\\specs\\x.md"]) {
    await refused(request, features, { key: "paths", specPath }, specPath);
  }
  const twice = await request.post(features, { data: { key: "csv-export" } });
  expect(twice.status()).toBe(409);
  expect(await twice.json()).toMatchObject({ code: "exists" });

  const board = await getBoard(request, project.id);
  expect(board.project).toMatchObject({ id: project.id, key: "elsewhere", repo: "mock/elsewhere" });
  expect(board.features.map((f) => f.key)).toEqual(["csv-export", "v1.6-workflow"]);
  for (const feature of board.features) {
    expect(feature.stages.map((s) => s.stage)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(feature.stages.map((s) => s.name)).toEqual([...STAGE_NAMES]);
    expect(feature.stages.every((s) => s.state === "not_started" && s.reported === false && s.evidence === null)).toBe(
      true,
    );
    expect(feature).toMatchObject({
      currentStage: 1,
      merged: false,
      pr: null,
      attention: { failed: 0, waiting: 0 },
      misses: [],
    });
  }
  expect(board.live).toEqual({ active: false, last: null, recent: [] });

  const patched = await request.patch(`/api/workflow/features/${csv.id}`, {
    data: { title: "CSV export", branch: "feature/csv" },
  });
  expect(patched.status()).toBe(200);
  expect(await patched.json()).toMatchObject({ key: "csv-export", title: "CSV export", branch: "feature/csv" });
  expect(featureOf(await getBoard(request, project.id), "csv-export")).toMatchObject({
    title: "CSV export",
    branch: "feature/csv",
  });

  const second = featureOf(board, "v1.6-workflow");
  expect((await request.delete(`/api/workflow/features/${second.id}`)).status()).toBe(204);
  expect((await getBoard(request, project.id)).features.map((f) => f.key)).toEqual(["csv-export"]);

  expect((await request.delete(`/api/workflow/projects/${project.id}`)).status()).toBe(204);
  expect(await listProjects(request)).toEqual([]);
  expect((await request.get(`/api/workflow/projects/${project.id}/board`)).status()).toBe(404);

  const unknown = "00000000-0000-0000-0000-000000000000";
  expect((await request.get(`/api/workflow/projects/${unknown}/board`)).status()).toBe(404);
  expect((await request.patch(`/api/workflow/features/${unknown}`, { data: { title: "x" } })).status()).toBe(404);
  expect((await request.delete(`/api/workflow/misses/${unknown}`)).status()).toBe(404);
});

test("E2E-98 @stage26 events and reported stages", async ({ request }) => {
  const project = await addProject(request, { ...ELSEWHERE, lessonsFile: "docs/LESSONS.md" });
  await addFeature(request, project.id, { key: "csv-export" });
  const key = project.key;
  const board = () => getBoard(request, project.id);
  const on = (tool: string, path: string, branch = "csv-export") => postEvent(request, key, { tool, branch, path });

  // An event on another branch is not the feature's.
  await on("Edit", "CLAUDE.md", "main");
  expect(stageOf(await board(), "csv-export", 2).state).toBe("not_started");
  expect((await listEvents(request, project.id))[0]).toMatchObject({ path: "CLAUDE.md", feature: null, stage: 2 });

  await on("Write", "specs/csv-export.md");
  let now = await board();
  expect(stageOf(now, "csv-export", 1)).toMatchObject({ state: "reported", reported: true, evidence: null });
  expect(featureOf(now, "csv-export").currentStage).toBe(1);

  await on("Edit", "CLAUDE.md");
  now = await board();
  expect(stageOf(now, "csv-export", 2).state).toBe("reported");
  expect(featureOf(now, "csv-export").currentStage).toBe(2);

  await on("Write", "tests/csv-export/export.test.ts");
  now = await board();
  expect(stageOf(now, "csv-export", 3).state).toBe("reported");
  expect(featureOf(now, "csv-export").currentStage).toBe(3);

  await on("Edit", "src/csv-export/index.ts");
  now = await board();
  expect(stageOf(now, "csv-export", 4).state).toBe("reported");
  expect(featureOf(now, "csv-export").currentStage).toBe(4);

  await postEvent(request, key, { tool: "Bash", branch: "csv-export", stage: 5 });
  now = await board();
  expect(stageOf(now, "csv-export", 5).state).toBe("reported");
  expect(featureOf(now, "csv-export").currentStage).toBe(5);

  await on("Edit", "README.md");
  expect(statesOf(await board(), "csv-export")).toEqual(statesOf(now, "csv-export"));

  await on("Edit", "docs/LESSONS.md");
  now = await board();
  expect(statesOf(now, "csv-export")).toEqual([
    "reported",
    "reported",
    "reported",
    "reported",
    "reported",
    "not_started",
    "reported",
    "not_started",
  ]);
  expect(featureOf(now, "csv-export").currentStage).toBe(5);

  expect(now.live.active).toBe(true);
  expect(now.live.last).toMatchObject({
    tool: "Edit",
    path: "docs/LESSONS.md",
    stage: 7,
    stageName: "Close loop",
    feature: { key: "csv-export" },
  });
  expect(now.live.recent).toHaveLength(8);
  expect(now.live.recent[0]?.path).toBe("docs/LESSONS.md");
  expect(now.live.recent[7]?.path).toBe("CLAUDE.md");

  const listed = await listEvents(request, project.id);
  expect(listed).toHaveLength(8);
  expect(listed.map((e) => e.path)).toEqual([
    "docs/LESSONS.md",
    "README.md",
    null,
    "src/csv-export/index.ts",
    "tests/csv-export/export.test.ts",
    "CLAUDE.md",
    "specs/csv-export.md",
    "CLAUDE.md",
  ]);
  expect(listed[1]).toMatchObject({ path: "README.md", stage: null, feature: "csv-export" });
  expect(listed[2]).toMatchObject({ tool: "Bash", stage: 5, feature: "csv-export" });
  expect(await listEvents(request, project.id, 3)).toHaveLength(3);

  // The hook's own clock is kept.
  await postEvent(request, key, { tool: "Edit", branch: "csv-export", path: "a.md", at: "2026-01-02T03:04:05.000Z" });
  const dated = (await listEvents(request, project.id, 200)).find((e) => e.path === "a.md");
  expect(dated?.at).toBe("2026-01-02T03:04:05.000Z");

  // A feature registered after its first events still shows them.
  await on("Edit", "src/later/a.ts", "later");
  await addFeature(request, project.id, { key: "later" });
  now = await board();
  expect(stageOf(now, "later", 4).state).toBe("reported");
  expect(featureOf(now, "later").currentStage).toBe(4);

  // Refused bodies add no event.
  const count = async () => (await listEvents(request, project.id, 200)).length;
  const before = await count();
  const events = "/api/workflow/events";
  const base = { project: key, tool: "Edit", branch: "csv-export" };
  await refused(request, events, { project: key, branch: "csv-export" }, "no tool");
  await refused(request, events, { ...base, stage: 9 }, "stage 9");
  await refused(request, events, { ...base, at: "yesterday" }, "a bad time");
  for (const path of ["/abs/x.ts", "a/../b.ts", "C:\\x.ts"]) await refused(request, events, { ...base, path }, path);
  await refused(request, events, { ...base, content: "secret" }, "file content");
  await refused(
    request,
    events,
    { ...base, tool_input: { file_path: "x", content: "secret" } },
    "the hook's own input",
  );
  expect((await request.post(events, { data: { project: "nope", tool: "Edit" } })).status()).toBe(404);
  const big = await request.post(events, {
    headers: { "content-type": "application/json" },
    data: JSON.stringify({ ...base, path: `${"a/".repeat(2490)}x.ts` }),
  });
  expect(big.status()).toBe(413);
  expect(await count()).toBe(before);

  // The log is append-only.
  expect((await request.delete(events)).status()).toBe(405);
  expect((await request.put(events, { data: base })).status()).toBe(405);
  expect((await request.delete(`/api/workflow/projects/${project.id}/events`)).status()).toBe(405);
  expect(await count()).toBe(before);
});

test("E2E-99 @stage26 misses and metrics", async ({ page, request }) => {
  const docId = await createDocument(page);

  const project: Project = await addProject(request, ELSEWHERE);
  const one: Feature = await addFeature(request, project.id, { key: "one" });
  const two: Feature = await addFeature(request, project.id, { key: "two" });
  const board = (): Promise<Board> => getBoard(request, project.id);

  expect((await board()).metrics).toEqual({
    misses: 0,
    closed: null,
    rules: null,
    tests: null,
    byStage: STAGE_NAMES.map((name, i) => ({ stage: i + 1, name, misses: 0 })),
    mostMissed: null,
  });

  const first = await logMiss(request, one.id, {
    what: "  The export dropped the header row  ",
    stage: 5,
    fix: "test",
  });
  expect(first).toMatchObject({ what: "The export dropped the header row", stage: 5, fix: "test", pr: null });
  let now = await board();
  expect(stageOf(now, "one", 7).state).toBe("waiting");
  expect(featureOf(now, "one")).toMatchObject({ currentStage: 1, attention: { failed: 0, waiting: 1 } });
  expect(featureOf(now, "one").misses).toEqual([{ ...first, state: "open", url: null }]);

  const linked = await request.patch(`/api/workflow/misses/${first.id}`, { data: { pr: 12 } });
  expect(linked.status()).toBe(200);
  expect(await linked.json()).toMatchObject({ id: first.id, pr: 12 });
  now = await board();
  expect(stageOf(now, "one", 7).state).toBe("reported");
  expect(featureOf(now, "one").misses[0]).toMatchObject({
    pr: 12,
    state: "unknown",
    url: "https://github.com/mock/elsewhere/pull/12",
  });

  await logMiss(request, one.id, { what: "No rule against skipping the lint step", stage: 5, fix: "rule", pr: 13 });
  await logMiss(request, two.id, { what: "A test was written after its code", stage: 3, fix: "rule" });
  now = await board();
  expect(now.metrics.misses).toBe(3);
  expect(now.metrics.byStage.map((s) => s.misses)).toEqual([0, 0, 1, 0, 2, 0, 0, 0]);
  expect(now.metrics.mostMissed).toBe(5);
  expect(stageOf(now, "two", 7).state).toBe("waiting");

  const last = await logMiss(request, two.id, { what: "Another late test", stage: 3, fix: "test" });
  now = await board();
  expect(now.metrics.byStage.map((s) => s.misses)).toEqual([0, 0, 2, 0, 2, 0, 0, 0]);
  expect(now.metrics.mostMissed).toBe(3);

  const misses = `/api/workflow/features/${one.id}/misses`;
  const ok = { what: "Something", stage: 4, fix: "rule" };
  await refused(request, misses, { ...ok, stage: 0 }, "stage 0");
  await refused(request, misses, { ...ok, fix: "other" }, "an unknown fix");
  await refused(request, misses, { ...ok, what: "   " }, "spaces only");
  await refused(request, misses, { ...ok, what: "x".repeat(501) }, "501 characters");
  for (const pr of [0, -1, 1.5]) await refused(request, misses, { ...ok, pr }, `pr ${pr}`);
  const nowhere = await request.post("/api/workflow/features/00000000-0000-0000-0000-000000000000/misses", {
    data: ok,
  });
  expect(nowhere.status()).toBe(404);

  expect((await request.delete(`/api/workflow/misses/${last.id}`)).status()).toBe(204);
  expect((await board()).metrics.misses).toBe(3);

  // The user's data is untouched.
  expect((await (await request.get("/api/conversations")).json()) as unknown[]).toHaveLength(1);
  expect((await getArtifact(request, docId)).currentVersion?.versionNo).toBe(1);

  await resetDb({ request });
  expect(await listProjects(request)).toEqual([]);
  expect(await (await request.get("/api/conversations")).json()).toEqual([]);
});

// Runs only with MODULES_OFF=1, against a server started with DISABLED_MODULES=evals,video,usage,workflow (§9.1).
test("E2E-100 @stage26 @modules-off Workflow switched off", async ({ page, request }) => {
  expect(moduleById(await getModules(request), "workflow").enabled).toBe(false);

  await page.goto("/");
  await expect(page.getByTestId("new-chat")).toBeVisible();
  await expect(page.getByTestId("workflow-link")).toHaveCount(0);

  for (const path of ["/workflow", "/api/workflow/projects", "/api/test/workflow/calls"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const posts: [string, unknown][] = [
    ["/api/workflow/projects", ELSEWHERE],
    ["/api/workflow/events", { project: "elsewhere", tool: "Edit" }],
    ["/api/test/workflow/github", { script: "default" }],
  ];
  for (const [path, data] of posts) expect((await request.post(path, { data })).status(), path).toBe(404);
  expect((await request.post("/api/test/reset")).status()).toBe(200);
});
