import type { ToolSet } from "ai";
import type { LucideIcon } from "lucide-react";
import type { ArtifactKind, ArtifactStore } from "@/lib/artifacts";

/**
 * One feature area of the app (PRD Addendum D, MOD2). A module declares here
 * everything the shell needs to know about it; the shell names no module itself.
 */
export type Module = {
  id: string;
  /** Shown in the sidebar and listed by GET /api/modules. */
  name: string;
  /**
   * Set on a page module: one with its own sidebar entry, which can be switched off.
   * `href` is the page the entry opens. `routes` are the URL prefixes of the module's
   * pages and API; only the route files under them may import the module's folder.
   */
  page?: { href: string; icon: LucideIcon; routes: string[] };
  /** What the module adds to chat: the model's tools, and the artifact kinds it owns. */
  chat?: { tools: (store: ArtifactStore, conversationId: string) => ToolSet; artifactKinds: ArtifactKind[] };
  /** Runs once when the server starts, after the migrations. */
  startup?: () => Promise<void>;
  /** Clears the module's data. Test-only: POST /api/test/reset. */
  reset?: () => Promise<void>;
};
