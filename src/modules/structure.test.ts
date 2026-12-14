import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modules } from "./index";
import { gateOf } from "./switch";

/**
 * The structure rules of PRD Addendum D, checked on the source tree:
 * - MOD4: code outside a page module's folder reaches it only through its route
 *   files and the module list, and one page module never imports another.
 * - MOD6: every page and route handler of a page module goes through its gate.
 */

const settings = vi.hoisted(() => ({ disabledModules: [] as string[] }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<typeof import("@/lib/env")>()), env: () => settings }));

beforeEach(() => {
  settings.disabledModules = [];
});

type PageModule = { id: string; routes: string[] };
type SourceFile = { path: string; imports: string[] };

const MODULE_LIST = "src/modules/index.ts";
const folderOf = (id: string) => `src/modules/${id}/`;

/** The URL a file under src/app answers at. Route groups such as (app) are not part of it. */
function urlOf(file: string): string | null {
  if (!file.startsWith("src/app/")) return null;
  const segments = file.slice("src/app/".length).split("/");
  return `/${segments.filter((s) => !/^\(.*\)$/.test(s)).join("/")}`;
}

const isRouteFileOf = (m: PageModule, file: string) => {
  const url = urlOf(file);
  return url !== null && m.routes.some((prefix) => url.startsWith(`${prefix}/`));
};

/** Every import that breaks MOD4, as a sentence. */
function boundaryViolations(pageModules: PageModule[], files: SourceFile[]): string[] {
  const found: string[] = [];
  for (const file of files) {
    const home = pageModules.find((m) => file.path.startsWith(folderOf(m.id)));
    for (const target of file.imports) {
      const owner = pageModules.find((m) => target.startsWith(folderOf(m.id)));
      if (!owner || owner === home) continue;
      if (home) {
        found.push(`${file.path} imports ${target}: the ${home.id} module may not import the ${owner.id} module`);
      } else if (file.path !== MODULE_LIST && !isRouteFileOf(owner, file.path)) {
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
const pageModules: PageModule[] = modules.flatMap((m) => (m.page ? [{ id: m.id, routes: m.page.routes }] : []));
const load = (file: string) =>
  import(/* @vite-ignore */ pathToFileURL(path.join(ROOT, file)).href) as Promise<Record<string, unknown>>;

describe("the import rule between modules (MOD4)", () => {
  const evals: PageModule = { id: "evals", routes: ["/evals", "/api/evals"] };
  const video: PageModule = { id: "video", routes: ["/video", "/api/video"] };
  const check = (file: string, target: string) =>
    boundaryViolations([evals, video], [{ path: file, imports: [target] }]);

  it("fails when code outside a page module reaches into it", () => {
    expect(check("src/lib/llm/provider.ts", "src/modules/evals/mock-model")).toHaveLength(1);
    expect(check("src/components/sidebar.tsx", "src/modules/evals/components/evals")).toHaveLength(1);
    expect(check("src/app/api/test/reset/route.ts", "src/modules/evals/runs")).toHaveLength(1);
    // Another module's route files are outside code too.
    expect(check("src/app/api/video/clips/route.ts", "src/modules/evals/runs")).toHaveLength(1);
  });

  it("fails when one page module imports another", () => {
    expect(check("src/modules/video/worker.ts", "src/modules/evals/runs")).toEqual([
      "src/modules/video/worker.ts imports src/modules/evals/runs: the video module may not import the evals module",
    ]);
  });

  it("allows a module's own files, its route files and the module list", () => {
    expect(check("src/modules/evals/runs.ts", "src/modules/evals/schema")).toEqual([]);
    expect(check("src/app/(app)/evals/page.tsx", "src/modules/evals/components/evals")).toEqual([]);
    expect(check("src/app/api/evals/runs/[id]/route.ts", "src/modules/evals/runs")).toEqual([]);
    expect(check(MODULE_LIST, "src/modules/evals/module")).toEqual([]);
    // A page module may use core and chat code.
    expect(check("src/modules/evals/attempt.ts", "src/lib/llm/calls")).toEqual([]);
  });

  it("is kept by every file under src", () => {
    expect(pageModules.map((m) => m.id)).toContain("evals");
    expect(tree.length).toBeGreaterThan(100);
    // The walk does see the imports the rule is about.
    expect(tree.find((f) => f.path === MODULE_LIST)?.imports).toContain("src/modules/evals/module");
    expect(boundaryViolations(pageModules, tree)).toEqual([]);
  });
});

describe.each(pageModules)("the $id module's off switch (MOD6)", (m) => {
  const files = tree.map((f) => f.path).filter((file) => isRouteFileOf(m, file));
  const handlers = files.filter((file) => file.endsWith("/route.ts"));
  const pages = files.filter((file) => file.endsWith("/page.tsx"));
  const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

  it("has its code in its own folder", () => {
    expect(tree.some((f) => f.path.startsWith(folderOf(m.id)))).toBe(true);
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
      expect(isRouteFileOf(m, `${dir}/layout.tsx`), `${file} has no layout of its module`).toBe(true);
    }
    const layout = (await load(`${dir}/layout.tsx`)).default as (props: { children: unknown }) => unknown;

    expect(layout({ children: "page" })).toBe("page");
    settings.disabledModules = [m.id];
    expect(() => layout({ children: "page" })).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
