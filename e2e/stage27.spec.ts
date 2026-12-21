import { expect, test } from "@playwright/test";
import { resetDb } from "./helpers";
import {
  TRACKED,
  addFeature,
  addProject,
  failedRead,
  featureOf,
  getBoard,
  getCalls,
  getLive,
  logMiss,
  pick,
  postEvent,
  readAtOf,
  refreshBoard,
  sha,
  stageOf,
  statesOf,
  track,
  type Board,
} from "./workflow-helpers";

// Stage 27 has no page: these scenarios use the API and the fake GitHub (docs/E2E_TESTS.md §9.1, §9.4).
test.beforeEach(resetDb);

const evidenceOf = (board: Board, key: string) => featureOf(board, key).stages.map((s) => s.evidence?.url ?? null);

test("E2E-101 @stage27 verified stages and their evidence", async ({ request }) => {
  const { project } = await track(request, ["alpha", "beta"]);
  const board = await getBoard(request, project.id);

  expect(board.github.status).toBe("ok");
  expect(Number.isNaN(readAtOf(board))).toBe(false);
  expect(board.project.defaultBranch).toBe("main");

  expect(statesOf(board, "alpha")).toEqual([
    "verified",
    "verified",
    "verified",
    "verified",
    "verified",
    "verified",
    "not_started",
    "verified",
  ]);
  const alpha = featureOf(board, "alpha");
  expect(alpha).toMatchObject({
    merged: true,
    pr: { number: 1, state: "merged", url: `${TRACKED}/pull/1` },
    currentStage: 8,
    attention: { failed: 0, waiting: 0 },
  });
  const links = evidenceOf(board, "alpha");
  expect(links[0]).toBe(`${TRACKED}/blob/main/specs/alpha.md`);
  expect(links[1]).toBe(`${TRACKED}/blob/main/CLAUDE.md`);
  expect(links[2]).toBe(`${TRACKED}/commit/${sha("a1")}`);
  expect(links[3]).toBe(`${TRACKED}/pull/1`);
  expect(links[4]).toBe(`${TRACKED}/commit/${sha("a9")}/checks`);
  expect(links[5]).toBe(`${TRACKED}/pull/1`);
  expect(links[7]).toBe(`${TRACKED}/actions/runs/800`);
  expect(stageOf(board, "alpha", 8).detail).toContain("2 days ago");
  for (const stage of alpha.stages) expect(stage.detail.trim(), `alpha stage ${stage.stage}`).not.toBe("");

  expect(statesOf(board, "beta")).toEqual([
    "verified",
    "verified",
    "verified",
    "verified",
    "verified",
    "waiting",
    "not_started",
    "verified",
  ]);
  const beta = featureOf(board, "beta");
  expect(beta).toMatchObject({
    merged: false,
    pr: { number: 2, state: "open" },
    currentStage: 6,
    attention: { failed: 0, waiting: 1 },
  });
  expect(stageOf(board, "beta", 4).detail).toContain("3 commits");
  expect(stageOf(board, "beta", 4).detail).toContain("stage 4: beta build");
  expect(stageOf(board, "beta", 6).evidence?.url).toBe(`${TRACKED}/pull/2`);

  // An event cannot verify, and cannot hide what GitHub says.
  await postEvent(request, project.key, { tool: "Bash", branch: "beta", stage: 6 });
  const after = await getBoard(request, project.id);
  expect(stageOf(after, "beta", 6)).toMatchObject({ state: "waiting", reported: true });
  const reported = after.features.flatMap((f) => f.stages.filter((s) => s.reported).map((s) => `${f.key} ${s.stage}`));
  expect(reported).toEqual(["beta 6"]);
});

test("E2E-102 @stage27 failed, waiting and missing gates", async ({ request }) => {
  const { project, features } = await track(request, ["gamma", "delta"]);
  const board = () => getBoard(request, project.id);

  let now = await board();
  expect(statesOf(now, "gamma")).toEqual([
    "not_started",
    "verified",
    "failed",
    "verified",
    "failed",
    "failed",
    "not_started",
    "verified",
  ]);
  expect(featureOf(now, "gamma")).toMatchObject({ currentStage: 6, attention: { failed: 3, waiting: 0 } });
  expect(stageOf(now, "gamma", 3).detail).toContain("implementation");
  expect(stageOf(now, "gamma", 5).detail).toContain("test");

  await postEvent(request, project.key, { tool: "Write", branch: "gamma", path: "specs/gamma.md" });
  expect(stageOf(await board(), "gamma", 1).state).toBe("reported");

  expect(statesOf(now, "delta")).toEqual([
    "not_started",
    "verified",
    "not_started",
    "not_started",
    "not_started",
    "not_started",
    "not_started",
    "verified",
  ]);
  expect(featureOf(now, "delta")).toMatchObject({ currentStage: 1, pr: null });

  await postEvent(request, project.key, { tool: "Edit", branch: "delta", path: "src/delta/a.ts" });
  now = await board();
  expect(stageOf(now, "delta", 4).state).toBe("reported");
  expect(featureOf(now, "delta").currentStage).toBe(4);

  // A spec that must hold a heading.
  const marked = await addFeature(request, project.id, {
    key: "marked",
    specPath: "docs/PRD.md",
    specMarker: "## Addendum Z",
  });
  now = await board();
  expect(stageOf(now, "marked", 1).state).toBe("not_started");
  expect(stageOf(now, "marked", 1).detail).toContain("Addendum Z");
  const patched = await request.patch(`/api/workflow/features/${marked.id}`, {
    data: { specMarker: "## Addendum F" },
  });
  expect(patched.status()).toBe(200);
  expect(stageOf(await board(), "marked", 1).state).toBe("verified");

  // Misses, and what GitHub says of their pull requests.
  const gamma = features.gamma;
  if (!gamma) throw new Error("gamma was not added");
  const fixed = await logMiss(request, gamma.id, { what: "Merged fix", stage: 5, fix: "rule", pr: 4 });
  now = await board();
  expect(stageOf(now, "gamma", 7).state).toBe("verified");
  expect(featureOf(now, "gamma").misses.find((m) => m.id === fixed.id)?.state).toBe("closed");

  const pending = await logMiss(request, gamma.id, { what: "Open fix", stage: 5, fix: "test", pr: 5 });
  now = await board();
  expect(stageOf(now, "gamma", 7).state).toBe("waiting");
  expect(featureOf(now, "gamma").misses.find((m) => m.id === pending.id)?.state).toBe("open");

  const dropped = await logMiss(request, gamma.id, { what: "Closed unmerged", stage: 3, fix: "rule", pr: 6 });
  expect(stageOf(await board(), "gamma", 7).state).toBe("failed");
  expect((await request.delete(`/api/workflow/misses/${dropped.id}`)).status()).toBe(204);

  const missing = await logMiss(request, gamma.id, { what: "No such pull request", stage: 3, fix: "rule", pr: 99 });
  expect(stageOf(await board(), "gamma", 7).state).toBe("failed");
  expect((await request.delete(`/api/workflow/misses/${missing.id}`)).status()).toBe(204);

  now = await board();
  expect(stageOf(now, "gamma", 7).state).toBe("waiting");
  expect(now.metrics).toMatchObject({ misses: 2, closed: 1, rules: 1, tests: 0 });

  // A merged feature comes back to Close loop while one of its misses is open.
  const alpha = await addFeature(request, project.id, { key: "alpha" });
  expect(featureOf(await board(), "alpha").currentStage).toBe(8);
  const open = await logMiss(request, alpha.id, { what: "Found after the merge", stage: 6, fix: "rule" });
  expect(featureOf(await board(), "alpha").currentStage).toBe(7);
  expect((await request.patch(`/api/workflow/misses/${open.id}`, { data: { pr: 4 } })).status()).toBe(200);
  now = await board();
  expect(featureOf(now, "alpha").currentStage).toBe(8);
  expect(stageOf(now, "alpha", 7).state).toBe("verified");
});

test("E2E-103 @stage27 the token, and reads that fail", async ({ request }) => {
  const { project } = await track(request, ["alpha", "delta"]);
  await postEvent(request, project.key, { tool: "Edit", branch: "delta", path: "src/delta/a.ts" });
  const texts: string[] = [];
  const read = async (id = project.id) => {
    const res = await request.get(`/api/workflow/projects/${id}/board`);
    expect(res.status()).toBe(200);
    const text = await res.text();
    texts.push(text);
    return JSON.parse(text) as Board;
  };
  const verified = (board: Board) => board.features.flatMap((f) => f.stages).filter((s) => s.state === "verified");

  await pick(request, "no-token");
  const without = await read();
  expect(without.github).toEqual({ status: "setup" });
  expect(without.project.defaultBranch).toBeNull();
  expect(featureOf(without, "alpha").stages.every((s) => s.state === "not_started" && s.evidence === null)).toBe(true);
  expect(stageOf(without, "delta", 4).state).toBe("reported");
  expect(without.metrics.closed).toBeNull();
  expect((await getCalls(request)).total).toBe(0);

  await pick(request, "token-rejected");
  const rejected = await read();
  failedRead(rejected, "token_rejected");
  expect(stageOf(rejected, "delta", 4).state).toBe("reported");
  expect(verified(rejected)).toEqual([]);

  await pick(request, "rate-limited");
  failedRead(await read(), "rate_limited");

  await pick(request, "unreachable");
  failedRead(await read(), "unreachable");

  await pick(request, "default");
  const elsewhere = await addProject(request, { name: "Elsewhere", repo: "mock/elsewhere" });
  failedRead(await read(elsewhere.id), "not_found");

  for (const text of texts) {
    expect(text).not.toContain("ghp_");
    expect(text).not.toContain("github_pat_");
  }
});

test("E2E-104 @stage27 the keep, Refresh and the strip's read", async ({ request }) => {
  const { project, features } = await track(request, ["alpha", "beta"]);
  const calls = async () => (await getCalls(request)).total;
  expect(await calls()).toBe(0);

  const first = await getBoard(request, project.id);
  const n = await calls();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(20);

  const second = await getBoard(request, project.id);
  expect(await calls()).toBe(n);
  expect(readAtOf(second)).toBe(readAtOf(first));

  const live = await getLive(request, project.id);
  expect(await calls()).toBe(n);
  expect(live.github).toEqual(first.github);
  expect(live.features).toEqual(first.features);

  const fresh = await refreshBoard(request, project.id);
  expect(await calls()).toBe(2 * n);
  expect(readAtOf(fresh)).toBeGreaterThan(readAtOf(first));

  // A write empties the keep.
  const beta = features.beta;
  if (!beta) throw new Error("beta was not added");
  await logMiss(request, beta.id, { what: "Open fix", stage: 5, fix: "test", pr: 5 });
  const written = await getBoard(request, project.id);
  expect(await calls()).toBeGreaterThan(2 * n);
  expect(stageOf(written, "beta", 7).state).toBe("waiting");

  // After a pick nothing is kept, and the strip's read does not read GitHub.
  await pick(request, "moved-on");
  const before = await calls();
  const unread = await getLive(request, project.id);
  expect(unread.github).toEqual({ status: "unread" });
  expect(unread.features.flatMap((f) => f.stages).filter((s) => s.state === "verified")).toEqual([]);
  expect(await calls()).toBe(before);
  const moved = await getBoard(request, project.id);
  expect(stageOf(moved, "beta", 6).state).toBe("verified");
  expect(stageOf(moved, "beta", 7).state).toBe("verified");

  await pick(request, "checks-running");
  const running = await getBoard(request, project.id);
  expect(stageOf(running, "beta", 5).state).toBe("not_started");
  expect(stageOf(running, "beta", 5).detail).toContain("still running");
  const kept = await calls();
  await postEvent(request, project.key, { tool: "Bash", branch: "beta", stage: 5 });
  expect(stageOf(await getBoard(request, project.id), "beta", 5).state).toBe("reported");
  expect(await calls()).toBe(kept);

  await pick(request, "upkeep-stale");
  const stale = await getBoard(request, project.id);
  expect(stageOf(stale, "alpha", 8).state).toBe("failed");
  expect(stageOf(stale, "alpha", 8).detail).toContain("20 days");

  // A failed read is kept like an answer.
  await pick(request, "unreachable");
  const start = await calls();
  const down = await getBoard(request, project.id);
  const once = await calls();
  expect(once).toBeGreaterThan(start);
  expect(await getBoard(request, project.id)).toEqual(down);
  expect(await calls()).toBe(once);

  await resetDb({ request });
  expect(await calls()).toBe(0);
});
