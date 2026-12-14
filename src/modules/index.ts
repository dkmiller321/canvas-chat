import type { ToolSet } from "ai";
import { dbArtifacts, type ArtifactStore } from "@/lib/artifacts";
import { chatModule } from "./chat/module";
import { evalsModule } from "./evals/module";
import { moduleEnabled } from "./switch";
import { videoModule } from "./video/module";
import type { Module } from "./types";

/**
 * Every module of the app, in sidebar order (PRD Addendum D, MOD1). The shell is
 * built from this list: the sidebar, the startup sequence, the test reset and the
 * tools of a chat turn. To add a module, add its declaration here.
 */
export const modules: Module[] = [chatModule, evalsModule, videoModule];

/** Only a page module can be switched off (MOD6), so the others never read the switch. */
const isOn = (m: Module) => m.routes === undefined || moduleEnabled(m.id);

/** The modules that DISABLED_MODULES does not switch off. */
export const enabledModules = (all: Module[] = modules) => all.filter(isOn);

/** Each enabled module's startup work, in list order. Runs once, after the migrations. */
export async function startModules(all: Module[] = modules) {
  for (const m of enabledModules(all)) await m.startup?.();
}

/** Clears each enabled module's data, in list order. Test-only. */
export async function resetModules(all: Module[] = modules) {
  for (const m of enabledModules(all)) await m.reset?.();
}

/**
 * The tools of a chat turn: every enabled module's, together. A module that adds
 * nothing to chat is skipped before its switch is read, so building a chat call
 * needs no environment unless a page module adds tools.
 */
export function toolsForChat(store: ArtifactStore, conversationId: string, all: Module[] = modules): ToolSet {
  const adding = all.filter((m) => m.chat !== undefined && isOn(m));
  return Object.assign({}, ...adding.map((m) => m.chat?.tools(store, conversationId)));
}

/** What GET /api/modules lists (docs/E2E_TESTS.md §7.2). */
export function describeModules(all: Module[] = modules) {
  return all.map((m) => ({
    id: m.id,
    name: m.name,
    page: m.page?.href ?? null,
    switchable: m.routes !== undefined,
    enabled: isOn(m),
    // The tools are only named here, never run, so no conversation is needed.
    tools: Object.keys(m.chat?.tools(dbArtifacts, "") ?? {}),
    artifactKinds: m.chat?.artifactKinds ?? [],
  }));
}
