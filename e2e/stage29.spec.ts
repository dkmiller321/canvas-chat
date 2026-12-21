import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { resetDb } from "./helpers";
import {
  TRACKED,
  acceptDialogs,
  card,
  column,
  featureOf,
  gate,
  getBoard,
  listEvents,
  listProjects,
  logMiss,
  pick,
  refresh,
  stageRow,
  track,
} from "./workflow-helpers";

test.beforeEach(resetDb);

const inColumn = (page: Page, key: string, n: number) =>
  column(page, n).locator(`[data-testid="feature-card"][data-feature-key="${key}"]`);

const unix = (text: string) => text.replace(/\r\n/g, "\n");

test("E2E-109 @stage29 a project and a feature from the page", async ({ page, request }) => {
  acceptDialogs(page);
  await page.goto("/workflow");
  await expect(page.getByTestId("workflow-empty")).toBeVisible();

  await page.getByTestId("project-name").fill("Tracked");
  await page.getByTestId("project-repo").fill("not a repo");
  await page.getByTestId("project-submit").click();
  await expect(page.getByTestId("project-error")).toBeVisible();
  expect(await listProjects(request)).toEqual([]);

  await page.getByTestId("project-repo").fill("mock/tracked");
  await page.getByTestId("project-submit").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("feature-card")).toHaveCount(0);
  const projects = await listProjects(request);
  expect(projects.map((p) => p.key)).toEqual(["tracked"]);
  const projectId = projects[0]?.id ?? "";

  await page.getByTestId("feature-add").click();
  await page.getByTestId("feature-key").fill("beta");
  await expect(page.getByTestId("feature-spec")).toHaveValue("specs/beta.md");
  await expect(page.getByTestId("feature-tests")).toHaveValue("tests/beta");
  await expect(page.getByTestId("feature-code")).toHaveValue("src/beta");
  await expect(page.getByTestId("feature-branch")).toHaveValue("beta");
  await page.getByTestId("feature-submit").click();
  await expect(inColumn(page, "beta", 6)).toHaveCount(1);

  await page.getByTestId("feature-add").click();
  await page.getByTestId("feature-key").fill("Bad Key");
  await page.getByTestId("feature-submit").click();
  await expect(page.getByTestId("feature-error")).toBeVisible();
  await expect(page.getByTestId("feature-card")).toHaveCount(1);

  await page.getByTestId("feature-key").fill("marked");
  await page.getByTestId("feature-title").fill("A marked spec");
  await page.getByTestId("feature-spec").fill("docs/PRD.md");
  await page.getByTestId("feature-marker").fill("## Addendum F");
  await page.getByTestId("feature-submit").click();
  await expect(page.getByTestId("feature-card")).toHaveCount(2);
  await expect(card(page, "marked")).toContainText("A marked spec");
  await expect(gate(page, "marked", 1)).toHaveAttribute("data-state", "verified");

  await card(page, "marked").click();
  await expect(page.getByTestId("feature-detail")).toHaveAttribute("data-feature-key", "marked");
  await page.getByTestId("feature-detail").getByTestId("feature-delete").click();
  await expect(page.getByTestId("feature-card")).toHaveCount(1);
  expect((await getBoard(request, projectId)).features.map((f) => f.key)).toEqual(["beta"]);
});

test("E2E-110 @stage29 misses on the page", async ({ page, request }) => {
  acceptDialogs(page);
  const { project } = await track(request, ["beta"]);
  await page.goto("/workflow");
  await card(page, "beta").click();
  const detail = page.getByTestId("feature-detail");
  await expect(detail).toHaveAttribute("data-feature-key", "beta");
  const items = detail.getByTestId("miss-item");
  await expect(items).toHaveCount(0);

  await expect(page.getByTestId("miss-what")).toHaveValue("");
  await page.getByTestId("miss-submit").click();
  await expect(page.getByTestId("miss-error")).toBeVisible();
  await expect(items).toHaveCount(0);

  const what = "The export dropped the header row";
  await page.getByTestId("miss-what").fill(what);
  await page.getByTestId("miss-stage").selectOption("5");
  await page.getByTestId("miss-fix-rule").check();
  await page.getByTestId("miss-pr").fill("5");
  await page.getByTestId("miss-submit").click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute("data-state", "open");
  await expect(items.first()).toHaveAttribute("data-stage", "5");
  await expect(items.first()).toContainText(what);
  await expect(items.first().locator(`a[href="${TRACKED}/pull/5"]`)).toHaveCount(1);
  await expect(stageRow(page, 7)).toHaveAttribute("data-state", "waiting");
  await expect(card(page, "beta")).toHaveAttribute("data-waiting", "2");
  await expect(page.getByTestId("miss-what")).toHaveValue("");

  await page.getByTestId("miss-what").fill("A second miss");
  await page.getByTestId("miss-stage").selectOption("3");
  await page.getByTestId("miss-fix-test").check();
  await page.getByTestId("miss-pr").fill("4");
  await page.getByTestId("miss-submit").click();
  await expect(items).toHaveCount(2);
  await expect(items.nth(1)).toHaveAttribute("data-state", "closed");
  await expect(stageRow(page, 7)).toHaveAttribute("data-state", "waiting");

  await items.first().getByTestId("miss-delete").click();
  await expect(items).toHaveCount(1);
  await expect(stageRow(page, 7)).toHaveAttribute("data-state", "verified");
  await expect(card(page, "beta")).toHaveAttribute("data-waiting", "1");
  expect(featureOf(await getBoard(request, project.id), "beta").misses).toHaveLength(1);
});

test("E2E-111 @stage29 loop metrics", async ({ page, request }) => {
  const { features } = await track(request, ["alpha", "beta"]);
  await page.goto("/workflow");
  await expect(page.getByTestId("metric-misses")).toHaveAttribute("data-value", "0");
  await expect(page.getByTestId("metrics-empty")).toBeVisible();
  await expect(page.getByTestId("miss-bar")).toHaveCount(0);
  await expect(page.getByTestId("metric-most-missed")).toHaveCount(0);

  const alpha = features.alpha?.id ?? "";
  const beta = features.beta?.id ?? "";
  await logMiss(request, beta, { what: "No rule for the lint step", stage: 5, fix: "rule", pr: 4 });
  await logMiss(request, beta, { what: "No test for the header row", stage: 5, fix: "test", pr: 5 });
  await logMiss(request, beta, { what: "A test came after its code", stage: 3, fix: "rule" });
  await logMiss(request, alpha, { what: "No test for an empty file", stage: 5, fix: "test", pr: 4 });
  await page.reload();

  await expect(page.getByTestId("metric-misses")).toHaveAttribute("data-value", "4");
  await expect(page.getByTestId("metric-closed")).toHaveAttribute("data-value", "2");
  await expect(page.getByTestId("metric-rules")).toHaveAttribute("data-value", "1");
  await expect(page.getByTestId("metric-tests")).toHaveAttribute("data-value", "1");
  const most = page.getByTestId("metric-most-missed");
  await expect(most).toHaveAttribute("data-stage", "5");
  await expect(most).toContainText("Verify");

  const counts = ["0", "0", "1", "0", "3", "0", "0", "0"];
  const stages = ["1", "2", "3", "4", "5", "6", "7", "8"];
  for (const testId of ["miss-bar", "miss-table-row"]) {
    const marks = page.getByTestId(testId);
    await expect(marks).toHaveCount(8);
    expect(await marks.evaluateAll((els) => els.map((el) => el.getAttribute("data-stage")))).toEqual(stages);
    expect(await marks.evaluateAll((els) => els.map((el) => el.getAttribute("data-count")))).toEqual(counts);
  }
  const row = page.locator('[data-testid="miss-table-row"][data-stage="5"]');
  await expect(row).toContainText("Verify");
  await expect(row).toContainText("3");
  await expect(page.getByTestId("metrics-empty")).toHaveCount(0);

  await pick(request, "no-token");
  await refresh(page);
  await expect(page.getByTestId("metric-misses")).toHaveAttribute("data-value", "4");
  for (const testId of ["metric-closed", "metric-rules", "metric-tests"]) {
    await expect(page.getByTestId(testId)).toHaveAttribute("data-value", "unknown");
  }
});

test("E2E-112 @stage29 the setup panel and the reporter", async ({ page, request, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { project } = await track(request, ["delta"]);
  await page.goto("/workflow");
  const origin = new URL(page.url()).origin;

  await page.getByTestId("setup-open").click();
  const panel = page.getByTestId("setup-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(".claude/settings.json");
  await expect(panel).toContainText(".claude/hooks/workflow-report.mjs");
  await expect(page.getByTestId("hooks-docs-date")).toContainText("Dec 21, 2026");

  const snippet = (await page.getByTestId("hooks-snippet").textContent()) ?? "";
  expect(JSON.parse(snippet)).toEqual({
    hooks: {
      PostToolUse: [
        {
          matcher: "Write|Edit|Bash|PowerShell",
          hooks: [
            {
              type: "command",
              command: "node",
              args: ["${CLAUDE_PROJECT_DIR}/.claude/hooks/workflow-report.mjs", origin, "tracked"],
              async: true,
            },
          ],
        },
      ],
    },
  });

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page.getByTestId("hooks-copy").click();
  await expect.poll(async () => unix(await clipboard())).toBe(unix(snippet));
  const script = (await page.getByTestId("reporter-script").textContent()) ?? "";
  expect(script.trim()).not.toBe("");
  await page.getByTestId("reporter-copy").click();
  await expect.poll(async () => unix(await clipboard())).toBe(unix(script));

  // The reporter runs, as Claude Code would run it.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "workflow-reporter-")));
  try {
    const file = join(root, "workflow-report.mjs");
    writeFileSync(file, script);
    const repo = join(root, "repo");
    mkdirSync(repo);
    const git = (...args: string[]) => {
      const done = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
      expect(done.status, `git ${args.join(" ")}: ${done.stderr}`).toBe(0);
    };
    git("init", "-q");
    git("symbolic-ref", "HEAD", "refs/heads/delta");

    const run = (address: string, toolName: string, toolInput: Record<string, unknown>) => {
      const started = Date.now();
      const done = spawnSync(process.execPath, [file, address, "tracked"], {
        cwd: root,
        env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
        input: JSON.stringify({
          session_id: "e2e-112",
          transcript_path: join(root, "transcript.jsonl"),
          cwd: repo,
          permission_mode: "default",
          hook_event_name: "PostToolUse",
          tool_name: toolName,
          tool_input: toolInput,
          tool_response: { success: true },
          tool_use_id: "toolu_e2e112",
        }),
        encoding: "utf8",
        timeout: 15_000,
      });
      return { code: done.status, ms: Date.now() - started, stderr: done.stderr };
    };
    const newest = async () => (await listEvents(request, project.id, 1))[0] ?? null;

    const wrote = run(origin, "Write", {
      file_path: join(repo, "src", "delta", "secret.ts"),
      content: "TOP-SECRET-CONTENT",
    });
    expect(wrote.code, wrote.stderr).toBe(0);
    await expect
      .poll(newest)
      .toMatchObject({ tool: "Write", path: "src/delta/secret.ts", branch: "delta", stage: 4, feature: "delta" });
    await expect(page.getByTestId("live-last")).toContainText("src/delta/secret.ts");
    await expect(gate(page, "delta", 4)).toHaveAttribute("data-state", "reported");

    const ran = run(origin, "Bash", { command: "pnpm test --reporter=SECRET-FLAG", description: "Run the tests" });
    expect(ran.code, ran.stderr).toBe(0);
    await expect.poll(newest).toMatchObject({ tool: "Bash", stage: 5, path: null });

    const listed = await request.get(`/api/workflow/projects/${project.id}/events?limit=200`);
    expect(listed.status()).toBe(200);
    const text = await listed.text();
    expect(text).not.toContain("TOP-SECRET-CONTENT");
    expect(text).not.toContain("SECRET-FLAG");

    const down = run("http://127.0.0.1:9", "Write", { file_path: join(repo, "src", "delta", "x.ts"), content: "x" });
    expect(down.code, down.stderr).toBe(0);
    expect(down.ms).toBeLessThan(5_000);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
