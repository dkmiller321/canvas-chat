import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOOKS_DOCS_DATE, REPORTER_PATH, REPORTER_SCRIPT, hooksSnippet } from "./reporter";

/**
 * The reporter is run as the program a tracked repository runs: saved to a file, given a
 * hook's input on standard input, and pointed at a server that keeps what it posts (W19).
 */

const root = realpathSync(mkdtempSync(join(tmpdir(), "workflow-reporter-unit-")));
const file = join(root, "workflow-report.mjs");
const repo = join(root, "repo");

/** A tracker that keeps each body it is sent. With `answer` false it never answers. */
async function tracker(answer = true) {
  const bodies: string[] = [];
  const server: Server = createServer((req, res) => {
    let text = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => (text += chunk));
    req.on("end", () => {
      bodies.push(`${req.method} ${req.url} ${text}`);
      if (answer) res.writeHead(202, { "content-type": "application/json" }).end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    address: `http://127.0.0.1:${port}`,
    bodies,
    /** The one event that was posted. */
    event: () => {
      expect(bodies).toHaveLength(1);
      const [method, path, ...rest] = (bodies[0] ?? "").split(" ");
      expect([method, path]).toEqual(["POST", "/api/workflow/events"]);
      return JSON.parse(rest.join(" ")) as Record<string, unknown>;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Run the reporter as a PostToolUse hook would, and wait for it to exit. */
function run(
  address: string,
  input: unknown,
  projectDir = repo,
  nodeFlags: string[] = [],
): Promise<{ code: number | null; ms: number }> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [...nodeFlags, file, address, "tracked"], {
      cwd: root,
      env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("close", (code) => resolve({ code, ms: Date.now() - started }));
    child.stdin.on("error", () => {});
    child.stdin.end(typeof input === "string" ? input : JSON.stringify(input));
  });
}

/** A PostToolUse input, as Claude Code's hooks reference documents it. */
const hookInput = (toolName: string, toolInput: Record<string, unknown>, cwd = repo) => ({
  session_id: "unit",
  transcript_path: join(root, "transcript.jsonl"),
  cwd,
  permission_mode: "default",
  hook_event_name: "PostToolUse",
  tool_name: toolName,
  tool_input: toolInput,
  tool_response: { success: true },
  tool_use_id: "toolu_unit",
});

/** What the reporter posts for one input. */
async function posted(input: unknown, projectDir = repo) {
  const server = await tracker();
  try {
    const done = await run(server.address, input, projectDir);
    expect(done.code).toBe(0);
    return { event: server.event(), text: server.bodies[0] ?? "" };
  } finally {
    await server.close();
  }
}

/**
 * What the reporter posts for each of many inputs, a few programs at a time. All at once,
 * fifty reporters starve each other of the processor and the slowest stop themselves
 * before they have posted, which is their rule and not what these tests are about.
 */
async function postedEach(inputs: unknown[]) {
  const AT_ONCE = 6;
  const events: Awaited<ReturnType<typeof posted>>[] = [];
  for (let at = 0; at < inputs.length; at += AT_ONCE) {
    events.push(...(await Promise.all(inputs.slice(at, at + AT_ONCE).map((input) => posted(input)))));
  }
  return events;
}

beforeAll(() => {
  writeFileSync(file, REPORTER_SCRIPT);
  mkdirSync(repo);
  for (const args of [
    ["init", "-q"],
    ["symbolic-ref", "HEAD", "refs/heads/csv-export"],
  ]) {
    const done = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    expect(done.status, `git ${args.join(" ")}: ${done.stderr}`).toBe(0);
  }
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const SPAWNING = 30_000;

describe("the reporter, run as a program (W19)", () => {
  it(
    "keeps the tool, the path inside the repository, the branch and the time, and nothing else",
    async () => {
      const before = Date.now();
      const { event, text } = await posted(
        hookInput("Write", { file_path: join(repo, "src", "csv", "export.ts"), content: "TOP-SECRET-CONTENT" }),
      );
      expect(event).toEqual({
        project: "tracked",
        tool: "Write",
        branch: "csv-export",
        path: "src/csv/export.ts",
        at: expect.any(String),
      });
      const at = Date.parse(String(event.at));
      expect(at).toBeGreaterThanOrEqual(before - 1_000);
      expect(at).toBeLessThanOrEqual(Date.now() + 1_000);
      expect(text).not.toContain("TOP-SECRET-CONTENT");
      expect(text).not.toContain("session_id");
    },
    SPAWNING,
  );

  it(
    "sends an edit's path and neither of its strings",
    async () => {
      const { event, text } = await posted(
        hookInput("Edit", { file_path: join(repo, "README.md"), old_string: "OLD-TEXT", new_string: "NEW-TEXT" }),
      );
      expect(event).toMatchObject({ tool: "Edit", path: "README.md" });
      expect(text).not.toMatch(/OLD-TEXT|NEW-TEXT/);
    },
    SPAWNING,
  );

  it(
    "turns a Windows path into a relative one with forward slashes",
    async () => {
      const { event } = await posted(
        hookInput("Edit", { file_path: "C:\\work\\repo\\src\\delta\\a.ts" }, "C:\\work\\repo"),
        "C:\\work\\repo",
      );
      expect(event.path).toBe("src/delta/a.ts");
    },
    SPAWNING,
  );

  it(
    "sends a path from the repository's top folder when Claude Code runs in a folder below it",
    async () => {
      const below = join(repo, "packages", "web");
      mkdirSync(join(below, "src"), { recursive: true });
      const [own, elsewhere] = await Promise.all([
        posted(hookInput("Write", { file_path: join(below, "src", "a.ts"), content: "x" }, below), below),
        posted(hookInput("Edit", { file_path: join(repo, "docs", "PRD.md") }, below), below),
      ]);
      expect(own.event).toMatchObject({ path: "packages/web/src/a.ts", branch: "csv-export" });
      expect(elsewhere.event).toMatchObject({ path: "docs/PRD.md" });
    },
    SPAWNING,
  );

  it(
    "sends no path, and still the event, for a path the tracker would refuse",
    async () => {
      const refused = [
        // A folder written one system's way and a file written the other's.
        ["/c/work/repo", "C:\\work\\repo\\src\\a.ts"],
        ["/work/repo", "/work/repo/c:x.ts"],
        ["/work/repo", "/work/repo/a\\b.ts"],
        ["/work/repo", `/work/repo/${"long/".repeat(70)}a.ts`],
      ] as const;
      const events = await Promise.all(
        refused.map(([dir, path]) => posted(hookInput("Write", { file_path: path, content: "x" }, dir), dir)),
      );
      for (const [i, { event }] of events.entries()) {
        expect(event, refused[i]?.[1]).toMatchObject({ tool: "Write" });
        expect(event, refused[i]?.[1]).not.toHaveProperty("path");
      }
      const dotted = await posted(
        hookInput("Write", { file_path: "/work/repo/..hidden/a.ts" }, "/work/repo"),
        "/work/repo",
      );
      expect(dotted.event.path).toBe("..hidden/a.ts");
    },
    SPAWNING,
  );

  it(
    "sends a file outside the project with no path",
    async () => {
      const outside = [
        ["C:\\work\\repo", "C:\\work\\other\\x.ts"],
        ["C:\\work\\repo", "D:\\x.ts"],
        ["C:\\work\\repo", "C:\\work\\repo"],
        ["/work/repo", "/work/repo-two/x.ts"],
        ["/work/repo", "/etc/passwd"],
      ] as const;
      const events = await Promise.all(
        outside.map(([dir, path]) => posted(hookInput("Write", { file_path: path, content: "x" }, dir), dir)),
      );
      for (const { event } of events) {
        expect(event).toMatchObject({ tool: "Write" });
        expect(event).not.toHaveProperty("path");
      }
    },
    SPAWNING,
  );

  it(
    "reports the test commands of the common runners as stage 5, and never the command",
    async () => {
      const commands = [
        "pnpm test",
        "pnpm test --reporter=SECRET-FLAG",
        "npm run test",
        "npm test -- --watch=false",
        "yarn test",
        "pnpm test:e2e --grep @stage26",
        "npx vitest run src/modules/workflow",
        "pnpm exec playwright test",
        "yarn jest",
        "pytest -q",
        "python -m pytest tests",
        "go test ./...",
        "cargo test",
        "./gradlew test",
        "make test",
        "cd app && npm test",
        "pnpm typecheck && pnpm test",
        "CI=1 MOCK_LLM=1 pnpm test:e2e",
        // A runner behind its package manager, and a manager's own flags.
        "pnpm vitest run",
        "pnpm playwright test",
        "pnpm -r test",
        "pnpm --filter web test",
        "pnpm -C app test",
        "npm --prefix app test",
        "yarn workspace web test",
        "npm t",
        "npm run test:unit",
        // What stands in front of a command.
        "(cd app && pnpm test)",
        "env CI=1 pnpm test",
        "cross-env CI=1 pnpm test",
        "time pnpm test",
        'FOO="a b" pnpm test',
        "npx -y vitest run",
        "npx --no-install jest",
        "npm exec jest",
        "uv run pytest",
        // Windows endings and other spellings.
        "pnpm.cmd test",
        "gradlew.bat test",
        ".\\node_modules\\.bin\\vitest.cmd run",
        "python3.12 -m pytest",
        "py -m pytest",
        "node --test",
        "turbo test",
        "nx test web",
        "rake test",
        "php artisan test",
        "make -C sub test",
        "docker compose exec app pnpm test",
        'pnpm test:e2e --grep "@stage2[89]" 2>&1 | tail -6',
        "pnpm test; if ($?) { git status }",
      ];
      const events = await postedEach(commands.map((command) => hookInput("Bash", { command, description: "Run it" })));
      for (const [i, { event, text }] of events.entries()) {
        expect(event, commands[i]).toMatchObject({ tool: "Bash", stage: 5 });
        expect(event, commands[i]).not.toHaveProperty("path");
        expect(event, commands[i]).not.toHaveProperty("command");
        expect(text).not.toContain("SECRET-FLAG");
        expect(text).not.toContain("Run it");
      }
    },
    SPAWNING,
  );

  it(
    "reports no stage for a command that runs no tests",
    async () => {
      const commands = [
        "pnpm install",
        "pnpm typecheck",
        "cat jest.config.js",
        "echo pytest",
        "ls tests",
        "git commit -m 'add a test'",
        "node scripts/contest.js",
        "pnpm run build",
        // A runner's name inside a message, in quotes or in a here-document, is not a run.
        'git commit -m "stage 29: misses\n\npnpm test: 412 passed"',
        "git commit -m \"$(cat <<'EOF'\nstage 29\n\nvitest run passes\nEOF\n)\"",
        'git commit -m "fix; pnpm test passes"',
        'echo "ran it && pnpm test ok"',
        "cat <<'EOF' > notes.md\npytest -q\nEOF",
        'git commit -F - <<EOF\nthe 5" case\npnpm test passes\nEOF',
        // Asking a runner about itself, and leaving the tests out.
        "vitest --version",
        "jest --listTests",
        "pnpm test:e2e --list",
        "./gradlew assemble -x test",
        // Installing a runner.
        "pnpm add -D vitest",
        "npm install jest",
        "pnpm exec tsc --noEmit",
        "pnpm exec prettier --check src/a.test.ts",
        "docker compose up -d",
      ];
      const events = await postedEach(commands.map((command) => hookInput("PowerShell", { command })));
      for (const [i, { event }] of events.entries()) {
        expect(event, commands[i]).toMatchObject({ tool: "PowerShell" });
        expect(event, commands[i]).not.toHaveProperty("stage");
      }
    },
    SPAWNING,
  );

  it(
    "posts nothing for input it cannot read, and still exits 0",
    async () => {
      const server = await tracker();
      try {
        for (const input of ["", "not json", "null", "[]", JSON.stringify({ tool_input: { file_path: "a.ts" } })]) {
          expect((await run(server.address, input)).code, JSON.stringify(input)).toBe(0);
        }
        expect(server.bodies).toEqual([]);
      } finally {
        await server.close();
      }
    },
    SPAWNING,
  );

  it(
    "reaches a tracker on 127.0.0.1 when its address says localhost, as Node 18 may not by itself",
    async () => {
      const server = await tracker();
      try {
        const address = server.address.replace("127.0.0.1", "localhost");
        // Without this flag Node 20 and later try both families; with it, localhost can be ::1 alone.
        const done = await run(address, hookInput("Write", { file_path: join(repo, "a.ts") }), repo, [
          "--no-network-family-autoselection",
        ]);
        expect(done.code).toBe(0);
        expect(server.event()).toMatchObject({ tool: "Write", path: "a.ts" });
      } finally {
        await server.close();
      }
    },
    SPAWNING,
  );

  it(
    "exits 0 when the server is down",
    async () => {
      const server = await tracker();
      await server.close();
      const done = await run(server.address, hookInput("Write", { file_path: join(repo, "a.ts"), content: "x" }));
      expect(done.code).toBe(0);
      expect(done.ms).toBeLessThan(2_000);
    },
    SPAWNING,
  );

  it(
    "gives up within 2 seconds when the server does not answer, and exits 0",
    async () => {
      const server = await tracker(false);
      try {
        const done = await run(server.address, hookInput("Write", { file_path: join(repo, "a.ts"), content: "x" }));
        expect(done.code).toBe(0);
        expect(done.ms).toBeLessThan(2_000);
        expect(server.bodies).toHaveLength(1);
      } finally {
        await server.close();
      }
    },
    SPAWNING,
  );
});

describe("the hooks snippet (W18)", () => {
  it("is the JSON of the contract, with the address and the key filled in", () => {
    expect(JSON.parse(hooksSnippet("http://localhost:3300", "canvas-chat"))).toEqual({
      hooks: {
        PostToolUse: [
          {
            matcher: "Write|Edit|Bash|PowerShell",
            hooks: [
              {
                type: "command",
                command: "node",
                args: [
                  "${CLAUDE_PROJECT_DIR}/.claude/hooks/workflow-report.mjs",
                  "http://localhost:3300",
                  "canvas-chat",
                ],
                async: true,
              },
            ],
          },
        ],
      },
    });
  });

  it("names the file the reporter is saved as, and the date the hook format was read", () => {
    expect(REPORTER_PATH).toBe(".claude/hooks/workflow-report.mjs");
    expect(HOOKS_DOCS_DATE).toBe("Dec 21, 2026");
  });

  it("holds a reporter that reads no content: it names neither `content` nor a string of an edit", () => {
    expect(REPORTER_SCRIPT).not.toMatch(/\.content|old_string|new_string|tool_response/);
  });
});
