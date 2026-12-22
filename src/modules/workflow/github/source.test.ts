import { afterEach, describe, expect, it, vi } from "vitest";
import { readFacts } from "../facts";
import { factsKeeper } from "../keep";
import { feature, project } from "../test-kit";
import { callsMade, pickScript, resetMock } from "./mock";
import { sourceFor } from "./source";

const subject = { project: project(), features: [feature("alpha"), feature("beta")], missPulls: [4, 99] };

afterEach(() => {
  vi.unstubAllGlobals();
  resetMock();
});

/** A global fetch that fails the test when anything reaches it. */
function forbidFetch() {
  const fetch = vi.fn(() => Promise.reject(new Error("fetch was called")));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("where GitHub comes from", () => {
  it("never calls fetch with MOCK_LLM=1, whatever the token holds", async () => {
    const fetch = forbidFetch();
    const source = sourceFor({ mockLlm: true, githubToken: "github_pat_real" });
    expect(source.hasToken()).toBe(true);
    const facts = await readFacts(source.client("mock/tracked"), subject.project, subject.features, subject.missPulls);
    expect(facts.defaultBranch).toBe("main");
    expect(facts.pulls).toMatchObject({ 4: "merged", 99: "missing" });
    for (const script of ["token-rejected", "rate-limited", "unreachable"] as const) {
      pickScript(script);
      await expect(readFacts(source.client("mock/tracked"), subject.project, [], [])).rejects.toThrow();
    }
    pickScript("default");
    await expect(readFacts(source.client("mock/elsewhere"), subject.project, [], [])).rejects.toMatchObject({
      code: "not_found",
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(callsMade().total).toBeGreaterThan(0);
  });

  it("has no token in the fake's no-token script, and the fake is then never called", async () => {
    pickScript("no-token");
    const keeper = factsKeeper({ source: () => sourceFor({ mockLlm: true, githubToken: "github_pat_real" }) });
    expect(await keeper.current(subject)).toEqual({ status: "setup" });
    expect(await keeper.refresh(subject)).toEqual({ status: "setup" });
    expect(callsMade().total).toBe(0);
  });

  it("makes no call with the real client and no token", async () => {
    const fetch = forbidFetch();
    const passed = vi.fn(() => Promise.reject(new Error("the client's fetch was called")));
    const keeper = factsKeeper({ source: () => sourceFor({ mockLlm: false, githubToken: "" }, passed) });
    expect(await keeper.current(subject)).toEqual({ status: "setup" });
    expect(await keeper.refresh(subject)).toEqual({ status: "setup" });
    expect(keeper.kept(subject)).toEqual({ status: "setup" });
    expect(fetch).not.toHaveBeenCalled();
    expect(passed).not.toHaveBeenCalled();
  });

  it("reads through the real client once there is a token", async () => {
    const asked: string[] = [];
    const answer = async (url: string) => {
      asked.push(new URL(url).pathname);
      return new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 });
    };
    const keeper = factsKeeper({ source: () => sourceFor({ mockLlm: false, githubToken: "github_pat_real" }, answer) });
    expect(await keeper.current(subject)).toMatchObject({ status: "error", code: "token_rejected" });
    expect(asked).toEqual(["/repos/mock/tracked"]);
  });
});
