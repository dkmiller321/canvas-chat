import { describe, expect, it } from "vitest";
import { failure, type GitHub, type GitHubSource } from "./github/client";
import { KEEP_MS, factsKeeper, type Subject } from "./keep";
import { fakeGitHub } from "./github/test-kit";
import { feature, project } from "./test-kit";

const subject: Subject = { project: project(), features: [feature("alpha")], missPulls: [] };

/** A keeper over a counted GitHub, with a clock the test moves. */
function setup(over: Partial<GitHub> = {}, token = true) {
  const { github, calls } = fakeGitHub(over);
  const clock = { now: new Date("2026-12-21T12:00:00Z").getTime() };
  const source: GitHubSource = { hasToken: () => token, client: () => github };
  const keeper = factsKeeper({ source: () => source, now: () => new Date(clock.now) });
  const reads = () => calls.filter((c) => c.method === "repo").length;
  return { keeper, calls, reads, clock };
}

describe("what is kept of GitHub's facts (W12)", () => {
  it("reuses a read for 60 seconds, and reads again after that", async () => {
    const { keeper, reads, clock } = setup();
    const first = await keeper.current(subject);
    expect(first).toMatchObject({ status: "ok", facts: { defaultBranch: "main" } });
    clock.now += KEEP_MS - 1;
    expect(await keeper.current(subject)).toBe(first);
    expect(reads()).toBe(1);
    clock.now += 1;
    const second = await keeper.current(subject);
    expect(reads()).toBe(2);
    expect(second).not.toBe(first);
    expect(second.status === "ok" && second.readAt.getTime()).toBe(clock.now);
  });

  it("keeps a failed read as well", async () => {
    const { keeper, reads, clock } = setup({
      repo: async () => {
        throw failure.unreachable();
      },
    });
    const failed = await keeper.current(subject);
    expect(failed).toMatchObject({ status: "error", code: "unreachable" });
    expect(failed.status === "error" && failed.message).toMatch(/GitHub did not answer/);
    clock.now += 30_000;
    expect(await keeper.current(subject)).toBe(failed);
    expect(reads()).toBe(1);
    clock.now += 30_000;
    await keeper.current(subject);
    expect(reads()).toBe(2);
  });

  it("makes one read of two requests at the same moment", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { keeper, reads } = setup({
      repo: async () => {
        await gate;
        return { defaultBranch: "main" };
      },
    });
    const both = Promise.all([keeper.current(subject), keeper.current(subject), keeper.refresh(subject)]);
    release();
    const [a, b, c] = await both;
    expect(reads()).toBe(1);
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it("always reads on a refresh", async () => {
    const { keeper, reads, clock } = setup();
    const first = await keeper.current(subject);
    clock.now += 1_000;
    const fresh = await keeper.refresh(subject);
    expect(reads()).toBe(2);
    expect(fresh).not.toBe(first);
    // What a refresh read is what is kept.
    expect(await keeper.current(subject)).toBe(fresh);
    expect(keeper.kept(subject)).toBe(fresh);
    expect(reads()).toBe(2);
  });

  it("is emptied for a project by a write, and for every project by a reset", async () => {
    const { keeper, reads } = setup();
    const other: Subject = { ...subject, project: project({ id: "p2", key: "other" }) };
    await keeper.current(subject);
    await keeper.current(other);
    keeper.forget(subject.project.id);
    expect(keeper.kept(subject)).toEqual({ status: "unread" });
    expect(keeper.kept(other).status).toBe("ok");
    await keeper.current(subject);
    expect(reads()).toBe(3);
    keeper.forget();
    expect(keeper.kept(subject)).toEqual({ status: "unread" });
    expect(keeper.kept(other)).toEqual({ status: "unread" });
  });

  it("does not keep a read that was under way when the project was written to", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { keeper, reads } = setup({
      repo: async () => {
        await gate;
        return { defaultBranch: "main" };
      },
    });
    const early = keeper.current(subject);
    keeper.forget(subject.project.id);
    release();
    expect((await early).status).toBe("ok");
    expect(keeper.kept(subject)).toEqual({ status: "unread" });
    await keeper.current(subject);
    expect(reads()).toBe(2);
  });

  it("has one read in flight for a project, also when the keep is emptied during a read", async () => {
    // Refresh is reading, a miss is logged, and the page asks for the board again.
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let running = 0;
    let most = 0;
    const { keeper, reads } = setup({
      repo: async () => {
        most = Math.max(most, ++running);
        await gate;
        running--;
        return { defaultBranch: "main" };
      },
    });
    const after: Subject = { ...subject, missPulls: [9] };
    const early = keeper.refresh(subject);
    keeper.forget(subject.project.id);
    // The same question after the keep was emptied is not answered by the read from before.
    const again = keeper.current(subject);
    const changed = keeper.current(after);
    await Promise.resolve();
    expect(reads()).toBe(1);
    release();
    const [first, second, third] = await Promise.all([early, again, changed]);
    expect(most).toBe(1);
    expect(reads()).toBe(3);
    expect(second).not.toBe(first);
    expect(keeper.kept(after)).toBe(third);
  });

  it("does not answer for a project that has changed since the read, even when nothing emptied the keep", async () => {
    // A request reads its rows, a write lands and empties the keep, and only then does the request ask for the facts.
    const { keeper, calls, reads } = setup();
    const after: Subject = { ...subject, missPulls: [9] };
    await keeper.current(subject);
    expect(reads()).toBe(1);
    expect(keeper.kept(after)).toEqual({ status: "unread" });
    const fresh = await keeper.current(after);
    expect(reads()).toBe(2);
    expect(calls.filter((c) => c.method === "pull").map((c) => c.args)).toEqual([[9]]);
    expect(keeper.kept(after)).toBe(fresh);
    // The same pull requests in another order, or named twice, are the same question.
    expect(await keeper.current({ ...after, missPulls: [9, 9] })).toBe(fresh);
    expect(reads()).toBe(2);
  });

  it("lets a read for the project as it was finish, and then reads it as it is", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let running = 0;
    let most = 0;
    const { keeper, reads } = setup({
      repo: async () => {
        most = Math.max(most, ++running);
        await gate;
        running--;
        return { defaultBranch: "main" };
      },
    });
    const after: Subject = { ...subject, features: [feature("alpha"), feature("beta")] };
    const both = Promise.all([keeper.current(subject), keeper.current(after)]);
    release();
    const [old, fresh] = await both;
    expect(reads()).toBe(2);
    expect(most).toBe(1);
    expect(old).not.toBe(fresh);
    expect(fresh.status === "ok" && Object.keys(fresh.facts.features)).toEqual(["f-alpha", "f-beta"]);
    expect(keeper.kept(after)).toBe(fresh);
  });

  it("never calls GitHub for the strip's read, however old what is kept", async () => {
    const { keeper, calls, clock } = setup();
    expect(keeper.kept(subject)).toEqual({ status: "unread" });
    expect(calls).toEqual([]);
    const read = await keeper.current(subject);
    const made = calls.length;
    clock.now += 10 * KEEP_MS;
    expect(keeper.kept(subject)).toBe(read);
    expect(calls).toHaveLength(made);
  });

  it("calls nothing without a token", async () => {
    const { keeper, calls } = setup({}, false);
    expect(await keeper.current(subject)).toEqual({ status: "setup" });
    expect(await keeper.refresh(subject)).toEqual({ status: "setup" });
    expect(keeper.kept(subject)).toEqual({ status: "setup" });
    expect(calls).toEqual([]);
  });

  it("lets a fault that is not GitHub's surface, and keeps nothing of it", async () => {
    const { keeper } = setup({
      repo: async () => {
        throw new TypeError("a bug in the reading");
      },
    });
    await expect(keeper.current(subject)).rejects.toThrow("a bug in the reading");
    expect(keeper.kept(subject)).toEqual({ status: "unread" });
  });
});
