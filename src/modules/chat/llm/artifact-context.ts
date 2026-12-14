import type { ArtifactStore } from "@/lib/artifacts";
import { openArtifactDetails } from "@/modules";
import type { ArtifactContext, OpenArtifact } from "./context";

/**
 * Current artifact state for the model, read from the store on every turn so
 * it includes the user's saved manual edits (PRD A5). The open artifact is the one
 * shown in the canvas, else the most recently created one.
 */
export async function loadArtifactContext(
  store: ArtifactStore,
  conversationId: string,
  openArtifactId: string | null,
): Promise<ArtifactContext> {
  const artifacts = (await store.listArtifactSummaries(conversationId)).filter((a) => a.version > 0);
  const openId =
    (openArtifactId && artifacts.some((a) => a.id === openArtifactId) ? openArtifactId : null) ??
    artifacts.at(-1)?.id ??
    null;
  if (!openId) return { artifacts, open: null };

  const artifact = await store.getArtifact(openId);
  const version = artifact?.currentVersion;
  if (!artifact || !version) return { artifacts, open: null };
  const listing = { id: artifact.id, title: artifact.title, version: version.versionNo };
  // The module that owns the kind says what the model sees of it (PRD MOD8).
  const details = openArtifactDetails({ kind: artifact.kind, language: artifact.language, content: version.content });
  const open = { ...listing, kind: artifact.kind, ...details } as OpenArtifact;
  return { artifacts, open };
}
