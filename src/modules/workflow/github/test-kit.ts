import type { Commit, GitHub, Pull } from "./client";

/** A GitHub for the unit tests of this module. */

export type FakeCall = { method: keyof GitHub; args: unknown[] };

/**
 * A GitHub that has nothing unless told otherwise, and remembers what it was asked.
 * `over` replaces single methods.
 */
export function fakeGitHub(over: Partial<GitHub> = {}): { github: GitHub; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const base: GitHub = {
    repo: async () => ({ defaultBranch: "main" }),
    file: async () => null,
    firstCommit: async () => null,
    compare: async () => null,
    pullOf: async () => null,
    pull: async () => null,
    checks: async () => [],
    reviews: async () => [],
    scheduledRuns: async () => null,
    runsOf: async () => [],
  };
  const merged = { ...base, ...over };
  const github = Object.fromEntries(
    (Object.keys(base) as (keyof GitHub)[]).map((method) => [
      method,
      (...args: unknown[]) => {
        calls.push({ method, args });
        return (merged[method] as (...a: unknown[]) => unknown)(...args);
      },
    ]),
  ) as unknown as GitHub;
  return { github, calls };
}

export const commitAt = (sha: string, day: number, subject = `commit ${sha}`): Commit => ({
  sha,
  subject,
  date: new Date(Date.UTC(2026, 10, day)).toISOString(),
});

export const pullOf = (number: number, state: Pull["state"] = "open"): Pull => ({
  number,
  state,
  headSha: `head${number}`,
  url: `https://github.com/mock/tracked/pull/${number}`,
});
