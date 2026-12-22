import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

/** The eight stages, in order (docs/E2E_TESTS.md §9). */
export const STAGE_NAMES = [
  "Specify",
  "Prepare",
  "Define done",
  "Build",
  "Verify",
  "Review",
  "Close loop",
  "Maintain",
] as const;

export type StageState = "not_started" | "reported" | "waiting" | "failed" | "verified";

/** The fake GitHub's script names (docs/E2E_TESTS.md §9.4). */
export type GitHubScript =
  | "default"
  | "no-token"
  | "token-rejected"
  | "rate-limited"
  | "unreachable"
  | "moved-on"
  | "checks-running"
  | "upkeep-stale";

export type Project = {
  id: string;
  key: string;
  name: string;
  repo: string;
  instructionFile: string;
  ciWorkflow: string;
  upkeepWorkflow: string | null;
  lessonsFile: string | null;
};

export type Feature = {
  id: string;
  key: string;
  title: string;
  branch: string;
  specPath: string;
  specMarker: string | null;
  testPaths: string[];
  codePaths: string[];
};

export type Stage = {
  stage: number;
  name: string;
  state: StageState;
  reported: boolean;
  detail: string;
  evidence: { label: string; url: string } | null;
};

export type Miss = {
  id: string;
  what: string;
  stage: number;
  fix: "test" | "rule";
  pr: number | null;
  state: "open" | "closed" | "unknown";
  url: string | null;
};

export type LiveEvent = {
  id: string;
  tool: string;
  path: string | null;
  branch: string | null;
  stage: number | null;
  stageName: string | null;
  feature: { key: string; title: string } | null;
  at: string;
};

/** One entry of GET …/events. */
export type ListedEvent = {
  id: string;
  tool: string;
  path: string | null;
  branch: string | null;
  stage: number | null;
  feature: string | null;
  at: string;
};

export type BoardFeature = Feature & {
  currentStage: number;
  merged: boolean;
  pr: { number: number; state: "open" | "merged" | "closed"; url: string } | null;
  attention: { failed: number; waiting: number };
  stages: Stage[];
  misses: Miss[];
};

export type GitHubState =
  | { status: "ok"; readAt: string }
  | { status: "setup" }
  | { status: "unread" }
  | { status: "error"; readAt: string; code: string; message: string };

export type Metrics = {
  misses: number;
  closed: number | null;
  rules: number | null;
  tests: number | null;
  byStage: { stage: number; name: string; misses: number }[];
  mostMissed: number | null;
};

/** The body of GET …/board (docs/E2E_TESTS.md §9.2). */
export type Board = {
  project: Project & { defaultBranch: string | null };
  github: GitHubState;
  live: { active: boolean; last: LiveEvent | null; recent: LiveEvent[] };
  features: BoardFeature[];
  metrics: Metrics;
};

export type Calls = {
  total: number;
  repo: number;
  file: number;
  commits: number;
  compare: number;
  pulls: number;
  pull: number;
  checks: number;
  reviews: number;
  runs: number;
};

/** The fake repository's pages on GitHub. */
export const TRACKED = "https://github.com/mock/tracked";

/** A commit written `a1` in §9.4 has the sha `a1` followed by 38 zeros. */
export const sha = (short: string) => short.padEnd(40, "0");

export async function addProject(request: APIRequestContext, body: Record<string, unknown>): Promise<Project> {
  const res = await request.post("/api/workflow/projects", { data: body });
  expect(res.status(), JSON.stringify(body)).toBe(201);
  return (await res.json()) as Project;
}

export async function listProjects(request: APIRequestContext): Promise<Project[]> {
  const res = await request.get("/api/workflow/projects");
  expect(res.status()).toBe(200);
  return (await res.json()) as Project[];
}

export async function addFeature(
  request: APIRequestContext,
  projectId: string,
  body: Record<string, unknown>,
): Promise<Feature> {
  const res = await request.post(`/api/workflow/projects/${projectId}/features`, { data: body });
  expect(res.status(), JSON.stringify(body)).toBe(201);
  return (await res.json()) as Feature;
}

/** "Track" of §9.5: the project on `mock/tracked`, and a feature for each key, in the order given. */
export async function track(request: APIRequestContext, keys: string[]) {
  const project = await addProject(request, {
    name: "Tracked",
    repo: "mock/tracked",
    upkeepWorkflow: ".github/workflows/upkeep.yml",
    lessonsFile: "docs/LESSONS.md",
  });
  expect(project.key).toBe("tracked");
  const features: Record<string, Feature> = {};
  for (const key of keys) features[key] = await addFeature(request, project.id, { key });
  return { project, features };
}

export async function getBoard(request: APIRequestContext, projectId: string): Promise<Board> {
  const res = await request.get(`/api/workflow/projects/${projectId}/board`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Board;
}

export async function refreshBoard(request: APIRequestContext, projectId: string): Promise<Board> {
  const res = await request.post(`/api/workflow/projects/${projectId}/refresh`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Board;
}

export async function getLive(request: APIRequestContext, projectId: string): Promise<Board> {
  const res = await request.get(`/api/workflow/projects/${projectId}/live`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Board;
}

/** "Post an event" of §9.5: the project's key and the fields given. It must be accepted. */
export async function postEvent(request: APIRequestContext, project: string, fields: Record<string, unknown>) {
  const res = await request.post("/api/workflow/events", { data: { project, ...fields } });
  expect(res.status(), JSON.stringify(fields)).toBe(202);
}

export async function listEvents(request: APIRequestContext, projectId: string, limit?: number) {
  const res = await request.get(`/api/workflow/projects/${projectId}/events${limit ? `?limit=${limit}` : ""}`);
  expect(res.status()).toBe(200);
  return (await res.json()) as ListedEvent[];
}

export async function logMiss(request: APIRequestContext, featureId: string, body: Record<string, unknown>) {
  const res = await request.post(`/api/workflow/features/${featureId}/misses`, { data: body });
  expect(res.status(), JSON.stringify(body)).toBe(201);
  return (await res.json()) as Pick<Miss, "id" | "what" | "stage" | "fix" | "pr">;
}

/** Pick the fake GitHub's script. It also empties what is kept of GitHub's answers. */
export async function pick(request: APIRequestContext, script: GitHubScript) {
  const res = await request.post("/api/test/workflow/github", { data: { script } });
  expect(res.status(), script).toBe(200);
}

export async function getCalls(request: APIRequestContext): Promise<Calls> {
  const res = await request.get("/api/test/workflow/calls");
  expect(res.status()).toBe(200);
  return (await res.json()) as Calls;
}

export function featureOf(board: Board, key: string): BoardFeature {
  const found = board.features.find((f) => f.key === key);
  if (!found) throw new Error(`No feature ${key} on the board`);
  return found;
}

/** "Stage N of a feature" of §9.5. */
export function stageOf(board: Board, key: string, n: number): Stage {
  const found = featureOf(board, key).stages[n - 1];
  if (!found || found.stage !== n) throw new Error(`Feature ${key} has no stage ${n}`);
  return found;
}

export const statesOf = (board: Board, key: string): StageState[] => featureOf(board, key).stages.map((s) => s.state);

/** A failed read's fields. */
export function failedRead(board: Board, code: string) {
  expect(board.github).toMatchObject({ status: "error", code });
  if (board.github.status !== "error") throw new Error("The read did not fail");
  expect(board.github.message.trim()).not.toBe("");
  expect(Number.isNaN(Date.parse(board.github.readAt))).toBe(false);
  return board.github;
}

export function readAtOf(board: Board): number {
  if (board.github.status !== "ok" && board.github.status !== "error") throw new Error("GitHub was not read");
  return Date.parse(board.github.readAt);
}

// ---- the page ----

export const card = (page: Page, key: string) =>
  page.locator(`[data-testid="feature-card"][data-feature-key="${key}"]`);

export const column = (page: Page, n: number) => page.locator(`[data-testid="board-column"][data-stage="${n}"]`);

/** A card's mark for one stage. */
export const gate = (page: Page, key: string, n: number) =>
  card(page, key).locator(`[data-testid="gate"][data-stage="${n}"]`);

/** One stage of the opened card. */
export const stageRow = (page: Page, n: number) =>
  page.getByTestId("feature-detail").locator(`[data-testid="stage-row"][data-stage="${n}"]`);

export async function statesOn(locator: Locator): Promise<(string | null)[]> {
  return locator.evaluateAll((els) => els.map((el) => el.getAttribute("data-state")));
}

/** Click Refresh and wait until the read is over. */
export async function refresh(page: Page) {
  const button = page.getByTestId("workflow-refresh");
  const done = page.waitForResponse((res) => /\/api\/workflow\/projects\/[^/]+\/refresh$/.test(res.url()));
  await button.click();
  expect((await done).status()).toBe(200);
  await expect(button).toBeEnabled();
}

/** Accept the confirmation a delete may ask for. */
export function acceptDialogs(page: Page) {
  page.on("dialog", (dialog) => void dialog.accept());
}
