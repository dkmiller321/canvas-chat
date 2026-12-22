import type { LanguageModel, ToolSet } from "ai";
import { dbArtifacts, type ArtifactKind, type ArtifactStore } from "@/lib/artifacts";
import { chatModule } from "./chat/module";
import { diagramsModule } from "./diagrams/module";
import { evalsModule } from "./evals/module";
import { moduleEnabled } from "./switch";
import { usageModule } from "./usage/module";
import { videoModule } from "./video/module";
import { workflowModule } from "./workflow/module";
import type { ChatPart, Module, OpenedArtifact } from "./types";

/**
 * Every module of the app, in sidebar order (PRD Addendum D, MOD1). The shell is
 * built from this list: the sidebar, the startup sequence, the test reset and the
 * tools of a chat turn. To add a module, add its declaration here.
 */
export const modules: Module[] = [chatModule, diagramsModule, evalsModule, videoModule, usageModule, workflowModule];

/** A module the app cannot run without never reads the switch (MOD6). */
const isOn = (m: Module) => m.alwaysOn === true || moduleEnabled(m.id);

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
 * What the enabled modules add to chat, in list order. A module that adds nothing
 * to chat is skipped before its switch is read, so building a chat call needs no
 * environment unless a module that can be switched off adds to chat.
 */
const chatParts = (all: Module[]): ChatPart[] => all.flatMap((m) => (m.chat !== undefined && isOn(m) ? [m.chat] : []));

/** The tools of a chat turn: every enabled module's, together. */
export function toolsForChat(store: ArtifactStore, conversationId: string, all: Module[] = modules): ToolSet {
  return Object.assign({}, ...chatParts(all).map((part) => part.tools(store, conversationId)));
}

/** Every enabled module's part of the model's instructions on a chat turn, in list order. */
export function instructionsForChat(all: Module[] = modules) {
  const parts = chatParts(all);
  return {
    rules: parts.flatMap((part) => part.instructions?.rules ?? []),
    guides: parts.flatMap((part) => part.instructions?.guides ?? []),
  };
}

/** What the module that owns an artifact kind declares about it. */
export const chatPartOf = (kind: ArtifactKind, all: Module[] = modules) =>
  chatParts(all).find((part) => part.artifactKinds.includes(kind));

/** What the model is shown of the open artifact, besides its listing. Its module decides. */
export const openArtifactDetails = (artifact: OpenedArtifact, all: Module[] = modules) =>
  chatPartOf(artifact.kind, all)?.open?.(artifact) ?? {};

/** The scripted model of MOCK_LLM=1. */
export function mockModel(modelId: string, all: Module[] = modules): LanguageModel {
  const owner = enabledModules(all).find((m) => m.mockModel !== undefined);
  if (!owner?.mockModel) throw new Error("No module has a mock model");
  return owner.mockModel(modelId);
}

/** What GET /api/modules lists (docs/E2E_TESTS.md §7.2). */
export function describeModules(all: Module[] = modules) {
  return all.map((m) => ({
    id: m.id,
    name: m.name,
    page: m.page?.href ?? null,
    switchable: m.alwaysOn !== true,
    enabled: isOn(m),
    // The tools are only named here, never run, so no conversation is needed.
    tools: Object.keys(m.chat?.tools(dbArtifacts, "") ?? {}),
    artifactKinds: m.chat?.artifactKinds ?? [],
  }));
}
