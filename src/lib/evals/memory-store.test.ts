import { describe, expect, it } from "vitest";
import { createMemoryStore } from "./memory-store";

const seed = { id: "doc-1", conversationId: "c1", kind: "document" as const, title: "Plan", content: "# Plan" };

describe("createMemoryStore", () => {
  it("starts from its seed, as version 1 by the user", async () => {
    const store = createMemoryStore([seed]);
    expect(await store.getArtifact("doc-1")).toMatchObject({
      id: "doc-1",
      kind: "document",
      title: "Plan",
      language: null,
      currentVersion: { versionNo: 1, author: "user", content: "# Plan" },
    });
    expect(await store.listArtifactSummaries("c1")).toEqual([
      { id: "doc-1", kind: "document", title: "Plan", version: 1 },
    ]);
    expect(await store.listArtifactSummaries("other")).toEqual([]);
    expect(await store.getArtifact("missing")).toBeNull();
  });

  it("appends versions and never rewrites one", async () => {
    const store = createMemoryStore([seed]);
    expect(await store.addVersion("doc-1", "# Plan B", "ai")).toMatchObject({ versionNo: 2, author: "ai" });
    expect((await store.getArtifact("doc-1"))?.currentVersion?.content).toBe("# Plan B");
    await expect(store.addVersion("missing", "x", "ai")).rejects.toThrow("not found");
  });

  it("creates artifacts as the database does, including a diagram that has no version yet", async () => {
    const store = createMemoryStore();
    const code = { conversationId: "c1", kind: "code" as const, title: "Fib", author: "ai" as const };
    const created = await store.createArtifact({ ...code, content: "print(1)", language: "python" });
    expect(created.versionNo).toBe(1);
    expect(await store.getArtifact(created.id)).toMatchObject({ language: "python", currentVersion: { versionNo: 1 } });

    const diagram = await store.createArtifact({ ...code, kind: "diagram", title: "Flow", content: null });
    expect(diagram.versionNo).toBe(0);
    expect((await store.getArtifact(diagram.id))?.currentVersion).toBeNull();
    expect(store.artifacts().map((a) => a.title)).toEqual(["Fib", "Flow"]);
  });

  it("keeps two stores apart", async () => {
    const one = createMemoryStore([seed]);
    const two = createMemoryStore([seed]);
    await one.addVersion("doc-1", "changed", "ai");
    expect((await two.getArtifact("doc-1"))?.currentVersion?.content).toBe("# Plan");
  });
});
