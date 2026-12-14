import type { ArtifactDto, ArtifactKind, ArtifactStore, VersionDto } from "@/lib/artifacts";

export type SeedArtifact = {
  id: string;
  conversationId: string;
  kind: ArtifactKind;
  title: string;
  content: string;
  language?: string;
};

type Entry = Omit<ArtifactDto, "currentVersion"> & { versions: VersionDto[] };

/**
 * Artifact storage for one eval attempt (PRD M3). It lives and dies with the
 * attempt, so a run cannot read or write the user's conversations or artifacts.
 */
export function createMemoryStore(seed: SeedArtifact[] = []): ArtifactStore & { artifacts(): ArtifactDto[] } {
  const entries = new Map<string, Entry>();
  const version = (entry: Entry, content: string, author: VersionDto["author"]): VersionDto => {
    const v = { versionNo: entry.versions.length + 1, author, content, createdAt: new Date().toISOString() };
    entry.versions.push(v);
    return v;
  };
  const dto = ({ versions, ...artifact }: Entry): ArtifactDto => ({
    ...artifact,
    currentVersion: versions.at(-1) ?? null,
  });

  for (const { content, ...artifact } of seed) {
    const entry: Entry = { ...artifact, language: artifact.language ?? null, versions: [] };
    version(entry, content, "user");
    entries.set(entry.id, entry);
  }

  return {
    artifacts: () => [...entries.values()].map(dto),
    async getArtifact(id) {
      const entry = entries.get(id);
      return entry ? dto(entry) : null;
    },
    async listArtifactSummaries(conversationId) {
      return [...entries.values()]
        .filter((e) => e.conversationId === conversationId)
        .map((e) => ({ id: e.id, kind: e.kind, title: e.title, version: e.versions.length }));
    },
    async createArtifact(input) {
      const entry: Entry = {
        id: crypto.randomUUID(),
        conversationId: input.conversationId,
        kind: input.kind,
        title: input.title,
        language: input.language ?? null,
        versions: [],
      };
      entries.set(entry.id, entry);
      if (input.content !== null) version(entry, input.content, input.author);
      return { id: entry.id, versionNo: entry.versions.length };
    },
    async addVersion(artifactId, content, author) {
      const entry = entries.get(artifactId);
      if (!entry) throw new Error(`Artifact ${artifactId} not found`);
      return version(entry, content, author);
    },
  };
}
