import { tool } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { dbArtifacts } from "@/lib/artifacts";
import { ALWAYS_ON_MODULES } from "@/lib/env";
import {
  chatPartOf,
  describeModules,
  enabledModules,
  instructionsForChat,
  mockModel,
  modules,
  openArtifactDetails,
  resetModules,
  startModules,
  toolsForChat,
} from "./index";
import { gateOf, moduleGate } from "./switch";
import type { Module } from "./types";

const settings = vi.hoisted(() => ({ disabledModules: [] as string[] }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<typeof import("@/lib/env")>()), env: () => settings }));

beforeEach(() => {
  settings.disabledModules = [];
});

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
const noInput = z.object({});
/** What a page module declares: its URL prefixes and its sidebar entry. */
const page = (href: string) => ({
  routes: [href],
  page: { href, icon: (() => null) as unknown as NonNullable<Module["page"]>["icon"] },
});

/** Three modules that record what the shell runs: one built in, two with a page. */
function fakes() {
  const ran: string[] = [];
  const hooks = (id: string) => ({
    startup: async () => void ran.push(`start ${id}`),
    reset: async () => void ran.push(`reset ${id}`),
  });
  const list: Module[] = [
    {
      id: "core-ish",
      name: "Built in",
      alwaysOn: true,
      ...hooks("core-ish"),
      chat: {
        tools: () => ({ write: tool({ inputSchema: noInput }) }),
        artifactKinds: ["document"],
        instructions: { rules: ["- write"], guides: ["Writing:"] },
      },
    },
    {
      id: "one",
      name: "One",
      ...page("/one"),
      ...hooks("one"),
      chat: {
        tools: () => ({ extra: tool({ inputSchema: noInput }) }),
        artifactKinds: [],
        instructions: { rules: ["- extra"], guides: ["Extras:"] },
      },
    },
    { id: "two", name: "Two", ...page("/two"), ...hooks("two") },
  ];
  return { list, ran };
}

describe("the module list (MOD1, MOD2)", () => {
  it("has unique ids, and each tool and artifact kind belongs to one module", () => {
    const described = describeModules();
    const unique = (values: string[]) => new Set(values).size === values.length;
    expect(unique(described.map((m) => m.id))).toBe(true);
    expect(unique(described.flatMap((m) => m.tools))).toBe(true);
    expect(unique(described.flatMap((m) => m.artifactKinds))).toBe(true);
  });

  it("names the tools a chat turn really gets", () => {
    const fromModules = describeModules().flatMap((m) => m.tools);
    expect(fromModules.sort()).toEqual(Object.keys(toolsForChat(dbArtifacts, "")).sort());
    expect(fromModules.sort()).toEqual([
      "create_code",
      "create_diagram",
      "create_document",
      "edit_document",
      "update_diagram",
    ]);
  });

  it("lets a module be switched off unless the app cannot run without it", () => {
    for (const m of modules) {
      // The env check and the declarations name the same modules.
      expect(ALWAYS_ON_MODULES.includes(m.id), m.id).toBe(m.alwaysOn === true);
      // A sidebar entry opens one of the module's own pages.
      if (m.page) expect(m.routes, m.id).toContain(m.page.href);
      // A module that can be switched off has routes to answer 404 on.
      if (!m.alwaysOn) expect(m.routes?.length ?? 0, m.id).toBeGreaterThan(0);
    }
    expect(describeModules().map((m) => [m.id, m.page, m.switchable])).toEqual([
      ["chat", null, false],
      ["diagrams", null, false],
      ["evals", "/evals", true],
      ["video", "/video", true],
      ["usage", "/usage", true],
      ["workflow", "/workflow", true],
    ]);
  });

  it("keeps Chat and Diagrams apart: each has its own tools and artifact kinds (MOD8)", () => {
    const [chat, diagrams] = describeModules();
    expect(chat).toMatchObject({
      id: "chat",
      tools: ["create_document", "create_code", "edit_document"],
      artifactKinds: ["document", "code"],
    });
    expect(diagrams).toMatchObject({
      id: "diagrams",
      tools: ["create_diagram", "update_diagram"],
      artifactKinds: ["diagram"],
    });
  });

  it("can switch off a module that has routes and no sidebar entry", () => {
    const apiOnly: Module = { id: "api-only", name: "API only", routes: ["/api/only"] };
    expect(describeModules([apiOnly])).toMatchObject([{ page: null, switchable: true, enabled: true }]);
    settings.disabledModules = ["api-only"];
    expect(describeModules([apiOnly])).toMatchObject([{ page: null, switchable: true, enabled: false }]);
    expect(enabledModules([apiOnly])).toEqual([]);
  });
});

describe("what a module declares about its artifact kinds (MOD8)", () => {
  it("shows the model the open artifact as its module describes it", () => {
    expect(openArtifactDetails({ kind: "document", language: null, content: "# Plan" })).toEqual({ content: "# Plan" });
    expect(openArtifactDetails({ kind: "code", language: "python", content: "print(1)" })).toEqual({
      language: "python",
      content: "print(1)",
    });
    expect(openArtifactDetails({ kind: "code", language: null, content: "x" })).toMatchObject({ language: "text" });
    const scene = JSON.stringify({ type: "excalidraw", elements: [] });
    expect(openArtifactDetails({ kind: "diagram", language: null, content: scene })).toEqual({ elements: [] });
  });

  it("says what the browser may save for a kind", () => {
    const diagram = chatPartOf("diagram");
    expect(diagram?.firstVersionFromBrowser).toBe(true);
    expect(diagram?.contentProblem?.("not a scene")).toBe("Content is not an Excalidraw scene");
    expect(diagram?.contentProblem?.(JSON.stringify({ type: "excalidraw", elements: [] }))).toBeNull();
    // Documents and code are saved as typed, and only by the user.
    expect(chatPartOf("document")?.firstVersionFromBrowser).toBeUndefined();
    expect(chatPartOf("code")?.contentProblem).toBeUndefined();
  });

  it("builds the model's instructions from the enabled modules, in list order", () => {
    const { list } = fakes();
    expect(instructionsForChat(list)).toEqual({ rules: ["- write", "- extra"], guides: ["Writing:", "Extras:"] });
    settings.disabledModules = ["one"];
    expect(instructionsForChat(list)).toEqual({ rules: ["- write"], guides: ["Writing:"] });
  });

  it("takes the mock model from the module that has one", () => {
    expect(mockModel("mock/alpha")).toMatchObject({ provider: "mock", modelId: "mock/alpha" });
    expect(() => mockModel("mock/alpha", fakes().list)).toThrow("No module has a mock model");
  });
});

describe("a switched-off module (MOD6)", () => {
  it("is left out of the enabled modules, and its startup and reset do not run", async () => {
    const { list, ran } = fakes();
    settings.disabledModules = ["one"];

    expect(enabledModules(list).map((m) => m.id)).toEqual(["core-ish", "two"]);
    await startModules(list);
    await resetModules(list);
    expect(ran).toEqual(["start core-ish", "start two", "reset core-ish", "reset two"]);
    expect(describeModules(list).map((m) => [m.id, m.enabled])).toEqual([
      ["core-ish", true],
      ["one", false],
      ["two", true],
    ]);
  });

  it("adds none of its tools to chat", () => {
    const { list } = fakes();
    expect(Object.keys(toolsForChat(dbArtifacts, "", list))).toEqual(["write", "extra"]);
    settings.disabledModules = ["one"];
    expect(Object.keys(toolsForChat(dbArtifacts, "", list))).toEqual(["write"]);
  });

  it("runs every module in list order when nothing is switched off", async () => {
    const { list, ran } = fakes();
    await startModules(list);
    expect(ran).toEqual(["start core-ish", "start one", "start two"]);
  });

  it("ignores an id that no module has", async () => {
    const { list } = fakes();
    settings.disabledModules = ["video", "nothing"];
    expect(enabledModules(list)).toHaveLength(3);
  });
});

describe("a module's gate (MOD6)", () => {
  it("lets its routes and pages through while the module is on", async () => {
    const gate = moduleGate("one");
    const handler = vi.fn(async (a: number, b: number) => a + b);
    const route = gate.route(handler);

    expect(await route(2, 3)).toBe(5);
    expect(handler).toHaveBeenCalledWith(2, 3);
    expect(() => gate.check()).not.toThrow();
  });

  it("answers 404 without running the handler while the module is off", () => {
    const gate = moduleGate("one");
    const handler = vi.fn(() => "ran");
    const route = gate.route(handler);
    settings.disabledModules = ["one"];

    expect(() => route()).toThrow(NOT_FOUND);
    expect(handler).not.toHaveBeenCalled();
    expect(() => gate.check()).toThrow(NOT_FOUND);
  });

  it("marks the handlers it wraps", () => {
    const handler = () => "ok";
    expect(gateOf(moduleGate("one").route(handler))).toBe("one");
    expect(gateOf(handler)).toBeUndefined();
  });
});
