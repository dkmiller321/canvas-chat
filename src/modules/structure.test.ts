import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modules } from "./index";
import { gateOf } from "./switch";

/**
 * The structure rules of PRD Addendum D, checked on the source tree:
 * - MOD4 and MOD8: code outside a module's folder reaches it only through its route
 *   files and the module list, and one module imports another only where the link
 *   is declared (`uses`).
 * - MOD6: every page and route handler of a module that can be switched off goes
 *   through its gate.
 */

const settings = vi.hoisted(() => ({ disabledModules: [] as string[] }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<typeof import("@/lib/env")>()), env: () => settings }));

beforeEach(() => {
  settings.disabledModules = [];
});

type Bounded = { id: string; routes: string[]; uses: string[] };
type SourceFile = { path: string; imports: string[] };

const MODULE_LIST = "src/modules/index.ts";
const folderOf = (id: string) => `src/modules/${id}/`;

/** The URL a file under src/app answers at. Route groups such as (app) are not part of it. */
function urlOf(file: string): string | null {
  if (!file.startsWith("src/app/")) return null;
  const segments = file.slice("src/app/".length).split("/");
  return `/${segments.filter((s) => !/^\(.*\)$/.test(s)).join("/")}`;
}

/** The module a file under src/app belongs to: the one with the longest declared route above it. */
function routeOwner(all: Bounded[], file: string): Bounded | undefined {
  const url = urlOf(file);
  if (url === null) return undefined;
  let best: { owner: Bounded; length: number } | undefined;
  for (const m of all) {
    for (const route of m.routes) {
      const matches = url === route || url.startsWith(`${route}/`);
      if (matches && route.length > (best?.length ?? -1)) best = { owner: m, length: route.length };
    }
  }
  return best?.owner;
}

/** Every import that breaks the rule, as a sentence. */
function boundaryViolations(all: Bounded[], files: SourceFile[]): string[] {
  const found: string[] = [];
  const inFolder = (file: string) => all.find((m) => file.startsWith(folderOf(m.id)));
  for (const file of files) {
    const home = inFolder(file.path);
    for (const target of file.imports) {
      const owner = inFolder(target);
      if (!owner || owner === home) continue;
      if (home) {
        if (!home.uses.includes(owner.id)) {
          found.push(`${file.path} imports ${target}: the ${home.id} module may not import the ${owner.id} module`);
        }
      } else if (file.path !== MODULE_LIST && routeOwner(all, file.path) !== owner) {
        found.push(`${file.path} imports ${target}: only ${owner.id}'s route files and the module list may`);
      }
    }
  }
  return found;
}

// --- The source tree ---

const ROOT = process.cwd();

function walk(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const child = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walk(child);
    return /\.tsx?$/.test(entry.name) ? [child] : [];
  });
}

/** What a file imports, as paths from the repository root. Packages are left out. */
function importsOf(file: string): string[] {
  const source = readFileSync(path.join(ROOT, file), "utf8");
  const specifiers = [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] ?? "");
  return specifiers.flatMap((s) => {
    if (s.startsWith("@/")) return [`src/${s.slice(2)}`];
    if (s.startsWith(".")) return [path.posix.join(path.posix.dirname(file), s)];
    return [];
  });
}

const tree: SourceFile[] = walk("src").map((file) => ({ path: file, imports: importsOf(file) }));
const bounded: Bounded[] = modules.map((m) => ({ id: m.id, routes: m.routes ?? [], uses: m.uses ?? [] }));
const switchable = modules.flatMap((m) => (m.alwaysOn ? [] : [{ id: m.id, routes: m.routes ?? [] }]));
const load = (file: string) =>
  import(/* @vite-ignore */ pathToFileURL(path.join(ROOT, file)).href) as Promise<Record<string, unknown>>;

describe("the import rule between modules (MOD4, MOD8)", () => {
  const chat: Bounded = {
    id: "chat",
    routes: ["/page.tsx", "/c", "/api/chat", "/api/artifacts/[id]/export"],
    uses: ["diagrams"],
  };
  const diagrams: Bounded = { id: "diagrams", routes: ["/api/artifacts/[id]/diagram-rewrite"], uses: [] };
  const evals: Bounded = { id: "evals", routes: ["/evals", "/api/evals"], uses: ["chat", "diagrams"] };
  const video: Bounded = { id: "video", routes: ["/video", "/api/video"], uses: [] };
  const check = (file: string, target: string) =>
    boundaryViolations([chat, diagrams, evals, video], [{ path: file, imports: [target] }]);

  it("fails when code outside a module reaches into it", () => {
    expect(check("src/lib/llm/provider.ts", "src/modules/evals/mock-model")).toHaveLength(1);
    expect(check("src/components/sidebar.tsx", "src/modules/evals/components/evals")).toHaveLength(1);
    expect(check("src/app/api/test/reset/route.ts", "src/modules/evals/runs")).toHaveLength(1);
    // Another module's route files are outside code too.
    expect(check("src/app/api/video/clips/route.ts", "src/modules/evals/runs")).toHaveLength(1);
  });

  it("fails when the shell or core reaches into Chat or Diagrams", () => {
    expect(check("src/components/sidebar.tsx", "src/modules/chat/conversations")).toEqual([
      "src/components/sidebar.tsx imports src/modules/chat/conversations: only chat's route files and the module list may",
    ]);
    expect(check("src/lib/llm/provider.ts", "src/modules/chat/llm/mock")).toHaveLength(1);
    expect(check("src/lib/artifacts.ts", "src/modules/diagrams/scene")).toHaveLength(1);
    // The route files of the artifact store belong to no module.
    expect(check("src/app/api/artifacts/[id]/versions/route.ts", "src/modules/diagrams/scene")).toHaveLength(1);
  });

  it("fails when one module imports another without a declared link", () => {
    expect(check("src/modules/video/worker.ts", "src/modules/evals/runs")).toEqual([
      "src/modules/video/worker.ts imports src/modules/evals/runs: the video module may not import the evals module",
    ]);
    expect(check("src/modules/video/rewrite.ts", "src/modules/chat/llm/calls")).toHaveLength(1);
    // Chat uses Diagrams, never the other way round.
    expect(check("src/modules/diagrams/tools.ts", "src/modules/chat/tools/document")).toEqual([
      "src/modules/diagrams/tools.ts imports src/modules/chat/tools/document: the diagrams module may not import the chat module",
    ]);
    expect(check("src/modules/chat/llm/calls.ts", "src/modules/evals/runs")).toHaveLength(1);
  });

  it("allows a module's own files, its route files and the module list", () => {
    expect(check("src/modules/evals/runs.ts", "src/modules/evals/schema")).toEqual([]);
    expect(check("src/app/(app)/evals/page.tsx", "src/modules/evals/components/evals")).toEqual([]);
    expect(check("src/app/api/evals/runs/[id]/route.ts", "src/modules/evals/runs")).toEqual([]);
    expect(check(MODULE_LIST, "src/modules/evals/module")).toEqual([]);
    expect(check("src/app/(app)/page.tsx", "src/modules/chat/components/new-chat")).toEqual([]);
    expect(check("src/app/(app)/c/[id]/page.tsx", "src/modules/chat/components/chat/chat-view")).toEqual([]);
    // Any module may use core.
    expect(check("src/modules/evals/attempt.ts", "src/lib/llm/call-limits")).toEqual([]);
  });

  it("allows the declared links: Chat uses Diagrams, Evals uses both", () => {
    expect(check("src/modules/chat/export/index.ts", "src/modules/diagrams/export-images")).toEqual([]);
    expect(check("src/modules/evals/attempt.ts", "src/modules/chat/llm/calls")).toEqual([]);
    expect(check("src/modules/evals/checks.ts", "src/modules/diagrams/scene")).toEqual([]);
  });

  it("gives a route file to the module with the longest route above it", () => {
    const rewrite = "src/app/api/artifacts/[id]/diagram-rewrite/route.ts";
    expect(check(rewrite, "src/modules/diagrams/rewrite")).toEqual([]);
    expect(check(rewrite, "src/modules/chat/llm/calls")).toHaveLength(1);
    const exported = "src/app/api/artifacts/[id]/export/route.ts";
    expect(check(exported, "src/modules/chat/export/index")).toEqual([]);
    // A route file wires up its own module only, even where that module uses another.
    expect(check(exported, "src/modules/diagrams/export-images")).toHaveLength(1);
    // The home page is Chat's; the layout beside it is the shell's.
    expect(check("src/app/(app)/layout.tsx", "src/modules/chat/components/chat-state")).toHaveLength(1);
  });

  it("is kept by every file under src", () => {
    expect(bounded.map((m) => m.id)).toEqual(["chat", "diagrams", "evals", "video", "usage", "workflow"]);
    expect(tree.length).toBeGreaterThan(100);
    // The walk does see the imports the rule is about.
    expect(tree.find((f) => f.path === MODULE_LIST)?.imports).toContain("src/modules/evals/module");
    expect(boundaryViolations(bounded, tree)).toEqual([]);
  });

  it("declares only links to modules that exist, and only the ones in the PRD", () => {
    expect(Object.fromEntries(bounded.map((m) => [m.id, m.uses]))).toEqual({
      chat: ["diagrams"],
      diagrams: [],
      evals: ["chat", "diagrams"],
      video: [],
      usage: [],
      workflow: [],
    });
  });

  it.each(bounded)("finds the $id module's code in its own folder, and route files for it", (m) => {
    expect(tree.some((f) => f.path.startsWith(folderOf(m.id)))).toBe(true);
    for (const route of m.routes) {
      expect(
        tree.some((f) => routeOwner(bounded, f.path) === m && (urlOf(f.path) ?? "").startsWith(route)),
        `${m.id} declares ${route}, where it has no route file`,
      ).toBe(true);
    }
  });
});

describe.each(switchable)("the $id module's off switch (MOD6)", (m) => {
  const owned = (file: string) => routeOwner(bounded, file)?.id === m.id;
  const files = tree.map((f) => f.path).filter(owned);
  const handlers = files.filter((file) => file.endsWith("/route.ts"));
  const pages = files.filter((file) => file.endsWith("/page.tsx"));
  const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

  it("has pages or handlers to switch off", () => {
    expect(handlers.length + pages.length).toBeGreaterThan(0);
  });

  it.each(handlers)("gates every handler of %s", async (file) => {
    const exported = Object.entries(await load(file)).filter(([name]) => METHODS.includes(name));
    expect(exported.length).toBeGreaterThan(0);
    for (const [name, handler] of exported) expect(gateOf(handler), `${file} ${name}`).toBe(m.id);
  });

  it.each(pages)("gates %s with a layout above it", async (file) => {
    // The nearest layout that still belongs to the module.
    let dir = path.posix.dirname(file);
    while (!tree.some((f) => f.path === `${dir}/layout.tsx`)) {
      dir = path.posix.dirname(dir);
      expect(owned(`${dir}/layout.tsx`), `${file} has no layout of its module`).toBe(true);
    }
    const layout = (await load(`${dir}/layout.tsx`)).default as (props: { children: unknown }) => unknown;

    expect(layout({ children: "page" })).toBe("page");
    settings.disabledModules = [m.id];
    expect(() => layout({ children: "page" })).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
