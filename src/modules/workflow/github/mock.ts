import { z } from "zod";
import {
  failure,
  type Check,
  type Commit,
  type Comparison,
  type GitHub,
  type GitHubSource,
  type Pull,
  type Review,
} from "./client";

/**
 * The fake GitHub of MOCK_LLM=1 (docs/E2E_TESTS.md §9.4). It answers from a script and
 * counts the calls it receives; nothing is fetched. A test picks the script through
 * POST /api/test/workflow/github.
 */

export const GITHUB_SCRIPTS = [
  "default",
  "no-token",
  "token-rejected",
  "rate-limited",
  "unreachable",
  "moved-on",
  "checks-running",
  "upkeep-stale",
] as const;
export type GitHubScript = (typeof GITHUB_SCRIPTS)[number];

export const scriptRequest = z.object({ script: z.enum(GITHUB_SCRIPTS) });

/** The kinds of call, as GET /api/test/workflow/calls reports them. */
const KINDS = ["repo", "file", "commits", "compare", "pulls", "pull", "checks", "reviews", "runs"] as const;
type Kind = (typeof KINDS)[number];
export type Calls = Record<Kind | "total", number>;

const noCalls = (): Calls => ({
  total: 0,
  repo: 0,
  file: 0,
  commits: 0,
  compare: 0,
  pulls: 0,
  pull: 0,
  checks: 0,
  reviews: 0,
  runs: 0,
});

type State = { script: GitHubScript; calls: Calls };

// On globalThis because Next bundles each route separately: the test routes and the board share one fake.
const holder = globalThis as typeof globalThis & { __workflowGitHub?: State };
const state = (): State => (holder.__workflowGitHub ??= { script: "default", calls: noCalls() });

/** Pick the script. The call counters are kept. */
export function pickScript(script: GitHubScript) {
  state().script = script;
}

/** How many calls the fake has received since the last reset. */
export const callsMade = (): Calls => ({ ...state().calls });

/** The default script again, and the counters at zero. */
export function resetMock() {
  holder.__workflowGitHub = { script: "default", calls: noCalls() };
}

// ---- the repository mock/tracked ----

const REPO = "mock/tracked";
const DAY = 86_400_000;
/** A commit written `a1` in the contract has the sha `a1` followed by 38 zeros. */
const sha = (short: string) => short.padEnd(40, "0");
const commit = (short: string, subject: string, day: number): Commit => ({
  sha: sha(short),
  subject,
  date: new Date(Date.UTC(2026, 10, day)).toISOString(),
});
const pullPage = (number: number) => `https://github.com/${REPO}/pull/${number}`;

const FILES_ON_MAIN: Record<string, string> = {
  "CLAUDE.md": "# Instructions\n",
  ".github/workflows/ci.yml": "name: CI\n",
  ".github/workflows/upkeep.yml": "name: Upkeep\n",
  "docs/LESSONS.md": "# Lessons\n",
  "specs/alpha.md": "# Alpha\n",
  "specs/beta.md": "# Beta\n",
  "docs/PRD.md": "# PRD\n\n## Addendum F\n\nThe tracker.\n",
};

/** The first commit under each path. In `gamma` the implementation came before its tests. */
const FIRST_COMMITS: Record<string, Commit> = {
  "tests/alpha": commit("a1", "alpha: tests", 1),
  "src/alpha": commit("a2", "alpha: build", 2),
  "tests/beta": commit("b1", "beta: tests", 3),
  "src/beta": commit("b2", "beta: build", 4),
  "src/gamma": commit("c1", "gamma: build", 5),
  "tests/gamma": commit("c2", "gamma: tests", 6),
};

/**
 * The tests' first commit against the implementation's: `base...head` and where the head stands.
 * In `gamma` the implementation's commit `c1` is behind the tests' `c2`, so it came first.
 */
const ORDER: Record<string, Comparison["status"]> = {
  [`${sha("a1")}...${sha("a2")}`]: "ahead",
  [`${sha("b1")}...${sha("b2")}`]: "ahead",
  [`${sha("c2")}...${sha("c1")}`]: "behind",
};

/** The branches still on GitHub, against `main`. `alpha` was deleted after its merge, and `delta` was never pushed. */
const BRANCHES: Record<string, Comparison> = {
  beta: { status: "ahead", aheadBy: 3, latest: commit("b9", "stage 4: beta build", 7) },
  gamma: { status: "ahead", aheadBy: 2, latest: commit("c9", "wip", 8) },
};

const PULL_OF_BRANCH: Record<string, number> = { alpha: 1, beta: 2, gamma: 3 };

const PULLS: Record<number, Pull> = {
  1: { number: 1, state: "merged", headSha: sha("a9"), url: pullPage(1) },
  2: { number: 2, state: "open", headSha: sha("b9"), url: pullPage(2) },
  3: { number: 3, state: "open", headSha: sha("c9"), url: pullPage(3) },
  // For misses to name.
  4: { number: 4, state: "merged", headSha: sha("d4"), url: pullPage(4) },
  5: { number: 5, state: "open", headSha: sha("d5"), url: pullPage(5) },
  6: { number: 6, state: "closed", headSha: sha("d6"), url: pullPage(6) },
};

const passed = (name: string): Check => ({ name, status: "completed", conclusion: "success" });

const CHECKS: Record<string, Check[]> = {
  [sha("a9")]: [passed("test"), passed("lint")],
  [sha("b9")]: [passed("test"), passed("lint")],
  [sha("c9")]: [{ name: "test", status: "completed", conclusion: "failure" }, passed("lint")],
};

const REVIEWS: Record<number, Review[]> = {
  1: [{ reviewer: "reviewer", state: "APPROVED" }],
  2: [],
  3: [{ reviewer: "reviewer", state: "CHANGES_REQUESTED" }],
};

const UPKEEP = ".github/workflows/upkeep.yml";

/** The fake's client for one repository. Each call is counted before it is answered, so a refused call counts too. */
function client(repo: string): GitHub {
  const answer = <T>(kind: Kind, value: () => T): Promise<T> => {
    const { script, calls } = state();
    calls[kind] += 1;
    calls.total += 1;
    if (script === "token-rejected") return Promise.reject(failure.tokenRejected());
    if (script === "rate-limited") return Promise.reject(failure.rateLimited());
    if (script === "unreachable") return Promise.reject(failure.unreachable());
    // Any repository but the one the fake has is not found, whatever is asked of it.
    if (repo !== REPO) return Promise.reject(failure.notFound(repo));
    return Promise.resolve(value());
  };
  const script = () => state().script;

  return {
    repo: () => answer("repo", () => ({ defaultBranch: "main" })),
    file: (path, ref, withText) =>
      answer("file", () => {
        const text = ref === "main" ? FILES_ON_MAIN[path] : undefined;
        return text === undefined ? null : { text: withText ? text : null };
      }),
    firstCommit: (path) => answer("commits", () => FIRST_COMMITS[path] ?? null),
    compare: (base, head) =>
      answer("compare", () => {
        if (base === "main") return BRANCHES[head] ?? null;
        const status = ORDER[`${base}...${head}`];
        return status ? { status, aheadBy: status === "ahead" ? 1 : 0, latest: null } : null;
      }),
    pullOf: (branch) => answer("pulls", () => PULLS[PULL_OF_BRANCH[branch] ?? 0] ?? null),
    pull: (number) =>
      answer("pull", () => {
        const pull = PULLS[number] ?? null;
        return pull && number === 5 && script() === "moved-on" ? { ...pull, state: "merged" as const } : pull;
      }),
    checks: (commitSha) =>
      answer("checks", () => {
        const checks = CHECKS[commitSha] ?? [];
        if (script() !== "checks-running" || commitSha !== sha("b9")) return checks;
        return checks.map((check) =>
          check.name === "test" ? { name: "test", status: "in_progress", conclusion: null } : check,
        );
      }),
    reviews: (number) =>
      answer("reviews", () =>
        number === 2 && script() === "moved-on"
          ? [{ reviewer: "reviewer", state: "APPROVED" }]
          : (REVIEWS[number] ?? []),
      ),
    scheduledRuns: (workflowFile) =>
      answer("runs", () =>
        workflowFile === UPKEEP
          ? [
              {
                status: "completed",
                conclusion: "success",
                startedAt: new Date(Date.now() - (script() === "upkeep-stale" ? 20 : 2) * DAY).toISOString(),
                url: `https://github.com/${REPO}/actions/runs/800`,
              },
            ]
          : null,
      ),
    runsOf: () => answer("runs", () => []),
  };
}

/** The fake as the tracker's source of GitHub. Whether there is a token is part of the script. */
export const mockSource: GitHubSource = {
  hasToken: () => state().script !== "no-token",
  client,
};
