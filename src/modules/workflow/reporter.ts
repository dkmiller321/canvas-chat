/**
 * What a tracked repository pastes in (PRD Addendum F, W18 and W19): the hooks snippet
 * for its `.claude/settings.json`, and the reporter the hook runs.
 *
 * The hook format was read from Claude Code's hooks reference on the date below
 * (code.claude.com/docs/en/hooks.md, found through code.claude.com/docs/llms.txt).
 */

export const HOOKS_DOCS_DATE = "Dec 21, 2026";
export const SETTINGS_PATH = ".claude/settings.json";
export const REPORTER_PATH = ".claude/hooks/workflow-report.mjs";

/**
 * The snippet for a tracked repository's settings file. The hook is a command and not an
 * HTTP request: an HTTP hook would post the whole hook input, file contents included.
 * `async` runs it in the background, so it can neither slow the agent nor change what it does.
 */
export function hooksSnippet(origin: string, projectKey: string): string {
  return JSON.stringify(
    {
      hooks: {
        PostToolUse: [
          {
            matcher: "Write|Edit|Bash|PowerShell",
            hooks: [
              {
                type: "command",
                command: "node",
                args: [`\${CLAUDE_PROJECT_DIR}/${REPORTER_PATH}`, origin, projectKey],
                async: true,
              },
            ],
          },
        ],
      },
    },
    null,
    2,
  );
}

/**
 * The reporter, as the page shows it and a tracked repository saves it. It is one file
 * with no dependency, so it is kept here as text. `String.raw` keeps its backslashes; it
 * holds no backtick and no dollar-brace.
 */
export const REPORTER_SCRIPT = String.raw`#!/usr/bin/env node
// Reports one tool call of Claude Code to the Workflow tracker of Canvas Chat.
//
// Save as .claude/hooks/workflow-report.mjs. A PostToolUse hook runs it as
//   node workflow-report.mjs <the tracker's address> <the project's key>
// with the hook's input on standard input.
//
// It sends the tool's name, the file's path inside the repository, the branch and the
// time. It sends stage 5 when a shell command runs a test suite. It never sends a file's
// content, a command or a prompt. It always exits 0, so it cannot fail the tool call,
// and it gives up within 2 seconds of starting.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

// The whole run stays inside 2 seconds: this long after the process started, it stops.
const GIVE_UP_MS = 1500;
// In whole milliseconds and never 0: the timers below take nothing else, and to Git 0 means no limit.
const left = () => Math.max(1, Math.floor(GIVE_UP_MS - process.uptime() * 1000));
setTimeout(() => process.exit(0), left());

const [address, project] = process.argv.slice(2);

// Does a shell line run tests? The line is read here and goes nowhere.

// Text that is not a command: the body of a here-document, and whatever is in quotes.
const HERE_DOCUMENT = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?![\w-])/g;
const QUOTED = /"(?:\\.|[^"\\])*"|'[^']*'/g;
// Programs that run tests whenever they run.
const RUNNERS = /^(vitest|jest|mocha|ava|pytest|py\.test|rspec|phpunit|tox|nox|ctest)$/;
// Programs that run tests when their first word is "test".
const WITH_TEST = /^(go|cargo|dotnet|deno|swift|mix|flutter|dart|zig|turbo|nx|rake|lein|playwright)$/;
// Package managers, the flags of theirs that take a value, and a script that runs tests by its name.
const MANAGERS = /^(npm|pnpm|yarn|bun)$/;
const MANAGER_VALUES = /^(--filter|-F|-C|--dir|--prefix|--cwd|-w|--workspace)$/;
const SCRIPT = /^(tests?|e2e)([:._-]\S*)?$/;
// A word that asks a runner about itself and runs nothing.
const ASKS = /^(--version|--help|--list|--listTests|--collect-only|--co|--showConfig)$/;

// A program's name, without its folder and its Windows ending.
const named = (word) =>
  word.replace(/^.*[\\/]/, "").toLowerCase().replace(/\.(cmd|bat|exe|ps1|sh)$/, "");

// The words after the flags in front. A flag in "values" takes the next word with it.
function afterFlags(words, values) {
  let at = 0;
  while (at < words.length && words[at].startsWith("-")) at += values && values.test(words[at]) ? 2 : 1;
  return words.slice(at);
}

// A command without what stands in front of it: variables, and programs that run another.
function unwrapped(words) {
  const [first = "", second = ""] = words;
  const tool = named(first);
  if (/^\w+=/.test(first)) return unwrapped(words.slice(1));
  if (/^(env|cross-env|dotenv|time|command|exec|sudo|nohup|npx|bunx|pnpx)$/.test(tool)) {
    return unwrapped(afterFlags(words.slice(1)));
  }
  if (MANAGERS.test(tool) && /^(exec|dlx|x)$/.test(second)) return unwrapped(afterFlags(words.slice(2)));
  if (/^(poetry|uv|pipenv|pdm|hatch|bundle)$/.test(tool) && /^(run|exec)$/.test(second)) {
    return unwrapped(afterFlags(words.slice(2)));
  }
  return words;
}

// True when the words of one command run a test suite.
function runsTestsIn(words) {
  const [first, ...args] = unwrapped(words);
  if (first === undefined || args.some((arg) => ASKS.test(arg))) return false;
  const tool = named(first);
  if (RUNNERS.test(tool)) return true;
  if (MANAGERS.test(tool)) {
    let rest = afterFlags(args, MANAGER_VALUES);
    if (rest[0] === "workspace") rest = rest.slice(2);
    if (rest[0] === "run" || rest[0] === "run-script") rest = afterFlags(rest.slice(1), MANAGER_VALUES);
    const script = rest[0] || "";
    return SCRIPT.test(script) || (tool === "npm" && /^(t|tst)$/.test(script)) || runsTestsIn(rest);
  }
  const [sub = "", next = ""] = afterFlags(args);
  if (WITH_TEST.test(tool)) return sub === "test" || (sub === "run" && next === "test");
  if (tool === "cypress") return sub === "run";
  if (tool === "node") return args.includes("--test");
  if (tool === "php") return sub === "artisan" && next === "test";
  if (/^(python[\d.]*|py)$/.test(tool)) {
    const module = args.indexOf("-m");
    return module >= 0 && /^(pytest|unittest|tox|nox)$/.test(args[module + 1] || "");
  }
  if (/^(mvn|mvnw|gradle|gradlew)$/.test(tool)) {
    const excludes = /^(-x|--exclude-task)$/;
    return args.some((arg, at) => /^(test|verify|check)$/.test(arg) && !excludes.test(args[at - 1] || ""));
  }
  if (tool === "make") return args.some((arg) => /^(tests?|check)$/.test(arg));
  if (/^(docker|docker-compose|podman)$/.test(tool)) {
    // A command run in a container: it follows the container's name.
    const at = args.findIndex((arg) => arg === "exec" || arg === "run");
    return at >= 0 && args.slice(at + 2).some((word, more) => runsTestsIn(args.slice(at + 2 + more)));
  }
  return false;
}

// True when one of the commands on a shell line runs a test suite.
function runsTests(line) {
  const commands = line.replace(HERE_DOCUMENT, (all, quote, word, rest) => rest).replace(QUOTED, '""');
  return commands.split(/&&|\|\||[;|&\n(){}]/).some((part) => runsTestsIn(part.trim().split(/\s+/).filter(Boolean)));
}

// The path rules of the folder's own system, told from its shape.
const pathsOf = (folder) => (/^[A-Za-z]:[\\/]|^\\\\/.test(folder) ? win32 : posix);

// The repository's top folder: the nearest one, at or above Claude Code's, that holds .git.
function repositoryOf(folder) {
  const path = pathsOf(folder);
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    if (existsSync(path.join(at, ".git"))) return at;
    if (path.dirname(at) === at) return folder;
  }
}

// A file's path inside the repository, with forward slashes. Null for a file outside it,
// and for a path the tracker would refuse, so that the rest of the event still goes.
function pathInside(root, file) {
  if (typeof file !== "string" || file === "") return null;
  const path = pathsOf(root);
  const inside = path.relative(path.resolve(root), path.resolve(root, file));
  if (inside === "" || inside.length > 300 || path.isAbsolute(inside)) return null;
  const parts = inside.split(path.sep);
  if (parts.includes("..")) return null;
  const slashed = parts.join("/");
  return /[\\\0]|^[A-Za-z]:/.test(slashed) ? null : slashed;
}

// The branch the repository is on. Null when it is on none, or when Git does not answer.
function branchOf(folder) {
  try {
    const name = execFileSync("git", ["-C", folder, "branch", "--show-current"], {
      encoding: "utf8",
      timeout: Math.min(1000, left()),
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    }).trim();
    return name === "" || name.length > 255 ? null : name;
  } catch {
    return null;
  }
}

async function standardInput() {
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function report() {
  if (!address || !project) return;
  const input = JSON.parse(await standardInput());
  const tool = input === null || typeof input !== "object" ? null : input.tool_name;
  if (typeof tool !== "string" || tool === "" || tool.length > 100) return;
  const toolInput = input.tool_input !== null && typeof input.tool_input === "object" ? input.tool_input : {};
  const folder = process.env.CLAUDE_PROJECT_DIR || (typeof input.cwd === "string" && input.cwd) || process.cwd();

  // Only these fields leave the repository.
  const event = { project, tool, at: new Date().toISOString() };
  const branch = branchOf(folder);
  if (branch) event.branch = branch;
  const path = pathInside(repositoryOf(folder), toolInput.file_path);
  if (path) event.path = path;
  if (typeof toolInput.command === "string" && runsTests(toolInput.command)) event.stage = 5;

  const send = (to) =>
    fetch(new URL("/api/workflow/events", to), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(left()),
    });
  try {
    await send(address);
  } catch (failure) {
    // Node 18 can take localhost for ::1 alone, and the tracker may listen on 127.0.0.1 only.
    const to = new URL(address);
    if (to.hostname !== "localhost" || /Timeout|Abort/.test(failure.name)) throw failure;
    to.hostname = "127.0.0.1";
    await send(to);
  }
}

// Whatever happens, the tool call is not failed.
report()
  .catch(() => {})
  .finally(() => process.exit(0));
`;
