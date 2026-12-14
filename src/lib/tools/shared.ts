import type { ArtifactDto, ArtifactKind, ArtifactStore } from "@/lib/artifacts";

/** What every agent tool shares, whichever module adds it to chat. */

/** A failure the model can act on: its message goes back to the model as the tool's result. */
export class ToolError extends Error {}

/** The output of a tool that saved a new version of an existing artifact. */
export type EditOutput = { artifactId: string; versionNo: number };

/** The artifact a tool call names, if it belongs to this conversation and is of one of the given kinds. */
export async function loadOwned(
  store: ArtifactStore,
  conversationId: string,
  artifactId: string,
  kinds: ArtifactKind[],
): Promise<ArtifactDto> {
  const artifact = await store.getArtifact(artifactId);
  if (!artifact || artifact.conversationId !== conversationId || !kinds.includes(artifact.kind)) {
    throw new ToolError(`No ${kinds.join(" or ")} with id ${artifactId} in this conversation.`);
  }
  return artifact;
}

/** The content of an artifact's current version. */
export function currentContent(artifact: ArtifactDto): string {
  if (!artifact.currentVersion) throw new ToolError(`"${artifact.title}" has no saved content yet. Try again shortly.`);
  return artifact.currentVersion.content;
}
