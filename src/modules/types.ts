import type { LanguageModel, ToolSet } from "ai";
import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { ArtifactKind, ArtifactStore } from "@/lib/artifacts";

/** An artifact as a module is asked about it: its kind, and the content of its current version. */
export type OpenedArtifact = { kind: ArtifactKind; language: string | null; content: string };

/** What a module adds to chat: the model's tools, the artifact kinds it owns, and how those kinds behave. */
export type ChatPart = {
  tools: (store: ArtifactStore, conversationId: string) => ToolSet;
  artifactKinds: ArtifactKind[];
  /**
   * The module's part of the model's instructions on a chat turn: `rules` are lines of
   * the opening list, `guides` are whole sections after it.
   */
  instructions?: { rules: string[]; guides: string[] };
  /** What the model is shown of the open artifact, when it is of one of these kinds. */
  open?: (artifact: OpenedArtifact) => Record<string, unknown>;
  /** Why the browser may not save this content as a version of one of these kinds, or null when it may. */
  contentProblem?: (content: string) => string | null;
  /** True when the browser saves version 1 on the AI's behalf, because the kind is drawn there. */
  firstVersionFromBrowser?: boolean;
};

/**
 * One feature area of the app (PRD Addendum D, MOD2). A module declares here
 * everything the shell needs to know about it; the shell names no module itself.
 */
export type Module = {
  id: string;
  /** Shown in the sidebar and listed by GET /api/modules. */
  name: string;
  /**
   * Where the module's route files are: URL prefixes of its pages and API, or one route
   * file. Only those files may import the module's folder from outside it (MOD4).
   */
  routes?: string[];
  /** True for a module the app cannot run without. Every other module can be switched off (MOD6). */
  alwaysOn?: boolean;
  /** The other modules whose code this one may import: the declared links of PRD Addendum D. */
  uses?: string[];
  /** The module's sidebar entry: the page it opens, and its icon. */
  page?: { href: string; icon: LucideIcon };
  /** A section of its own at the top of the sidebar, for a module that needs more than a link. */
  sidebar?: () => Promise<ComponentType>;
  /** What the module adds to chat. */
  chat?: ChatPart;
  /** The scripted model that answers in place of the provider while MOCK_LLM=1. One module has it. */
  mockModel?: (modelId: string) => LanguageModel;
  /** Runs once when the server starts, after the migrations. */
  startup?: () => Promise<void>;
  /** Clears the module's data. Test-only: POST /api/test/reset. */
  reset?: () => Promise<void>;
};
