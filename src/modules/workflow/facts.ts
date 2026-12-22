import type { Check, Commit, GitHub, Pull, Review, Run } from "./github/client";
import type { FeatureSettings, ProjectSettings, PullState } from "./types";

/**
 * GitHub's facts for one project: everything the stage rules need, read in one pass and
 * kept as plain data. Reading them is the only place the module calls GitHub.
 */

/** Which of the tests' first commit and the implementation's first commit came first, by ancestry. */
export type Order = "tests_first" | "code_first" | "same_commit" | "unrelated";

export type FeatureFacts = {
  /** The spec on the default branch: whether the file is there, and whether it holds the marker (true with none set). */
  spec: { found: boolean; marker: boolean };
  pull: Pull | null;
  /** The branch against the default branch. Null when it is not on GitHub, or was not read because its pull request is merged. */
  branch: { ahead: number; latest: Commit | null } | null;
  /** The commit whose checks count: the pull request's head, or else the branch's newest commit. */
  head: string | null;
  /** The first commit of the test paths, and of the implementation paths. */
  tests: Commit | null;
  code: Commit | null;
  /** Null unless both sides have a commit. */
  order: Order | null;
  /** The head's check runs, or its workflow runs when GitHub refused the check runs. Null with no head. */
  checks: Check[] | null;
  /** Null with no pull request. */
  reviews: Review[] | null;
};

export type ProjectFacts = {
  defaultBranch: string;
  instructionFile: boolean;
  ciWorkflow: boolean;
  /** The upkeep workflow's scheduled runs, newest first. Null when the project names none, or GitHub has no such workflow. */
  upkeep: Run[] | null;
  /** By feature id. */
  features: Record<string, FeatureFacts>;
  /** The pull requests the misses name, by number. */
  pulls: Record<number, PullState | "missing">;
};

/** The earliest of several commits. Their dates only pick among paths of one side; the order of the two sides is asked of GitHub. */
function earliest(commits: (Commit | null)[]): Commit | null {
  let first: Commit | null = null;
  for (const commit of commits) {
    if (commit && (!first || Date.parse(commit.date) < Date.parse(first.date))) first = commit;
  }
  return first;
}

async function orderOf(github: GitHub, tests: Commit | null, code: Commit | null): Promise<Order | null> {
  if (!tests || !code) return null;
  if (tests.sha === code.sha) return "same_commit";
  const compared = await github.compare(tests.sha, code.sha);
  if (!compared) return "unrelated";
  if (compared.status === "ahead") return "tests_first";
  if (compared.status === "behind") return "code_first";
  return compared.status === "identical" ? "same_commit" : "unrelated";
}

/** What reads a commit's check runs. */
type ChecksOf = GitHub["checks"];

/**
 * A token that may not read check runs is refused for every commit of the repository. So
 * within one read the first refusal stands for the rest: the features after it go straight
 * to the workflow runs, and the fallback costs the read one call, not one for each feature.
 */
function refusedOnce(github: GitHub): ChecksOf {
  let first: Promise<unknown> | null = null;
  let refused = false;
  return async (sha) => {
    // Features are read side by side: the others wait for the first answer.
    if (first) await first.catch(() => {});
    if (refused) return "refused";
    const asked = github.checks(sha);
    first ??= asked;
    const answer = await asked;
    if (answer === "refused") refused = true;
    return answer;
  };
}

async function readFeature(
  github: GitHub,
  checksOf: ChecksOf,
  defaultBranch: string,
  feature: FeatureSettings,
): Promise<FeatureFacts> {
  const pull = await github.pullOf(feature.branch);
  // A merged pull request's branch is usually deleted, and the pull request already shows the work.
  const compared = pull?.state === "merged" ? null : await github.compare(defaultBranch, feature.branch);
  const branch = compared ? { ahead: compared.aheadBy, latest: compared.latest } : null;
  // A pull request that was closed without merging says nothing of what its branch did afterwards:
  // while the branch is still there, the branch speaks. Otherwise GitHub keeps a pull request's head
  // after a merge and after its branch is deleted, so the history is read from there when there is
  // one (a squash merge loses it on the default branch).
  const pullHead = pull && !(pull.state === "closed" && branch) ? pull.headSha : null;
  const history = pullHead ?? (branch ? feature.branch : defaultBranch);
  const head = pullHead ?? branch?.latest?.sha ?? null;

  const [spec, tests, code, checked, reviews] = await Promise.all([
    github.file(feature.specPath, defaultBranch, feature.specMarker !== null),
    Promise.all(feature.testPaths.map((path) => github.firstCommit(path, history))).then(earliest),
    Promise.all(feature.codePaths.map((path) => github.firstCommit(path, history))).then(earliest),
    head ? checksOf(head) : null,
    pull ? github.reviews(pull.number) : null,
  ]);
  const [order, checks] = await Promise.all([
    orderOf(github, tests, code),
    // The same token can read the commit's workflow runs where it may not read its check runs.
    checked === "refused" && head ? github.runsOf(head) : checked === "refused" ? null : checked,
  ]);

  return {
    spec: { found: spec !== null, marker: feature.specMarker === null || holdsMarker(spec?.text, feature.specMarker) },
    pull,
    branch,
    head,
    tests,
    code,
    order,
    checks,
    reviews,
  };
}

/**
 * Within one read, the same question is asked of GitHub once. Features often share a spec
 * file (one PRD with a marker for each) or a test path, and the whole file would be fetched
 * again for each of them.
 */
function askingOnce(github: GitHub): GitHub {
  const asked = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, ask: () => Promise<T>): Promise<T> => {
    const known = asked.get(key) as Promise<T> | undefined;
    if (known) return known;
    const answer = ask();
    asked.set(key, answer);
    return answer;
  };
  return {
    ...github,
    file: (path, ref, withText) => once(`file ${withText} ${ref} ${path}`, () => github.file(path, ref, withText)),
    firstCommit: (path, ref) => once(`first ${ref} ${path}`, () => github.firstCommit(path, ref)),
  };
}

/** True when some line of the text starts with the marker, as a heading does: `## Addendum F — …` holds `## Addendum F`. */
export function holdsMarker(text: string | null | undefined, marker: string): boolean {
  const wanted = marker.trim();
  return (text ?? "").split(/\r?\n/).some((line) => line.trim().startsWith(wanted));
}

/**
 * One read of a project. It fails as a whole, with a `GitHubError`, on a rejected token,
 * a repository the token cannot read, a rate limit or no answer. Features are read side
 * by side.
 */
export async function readFacts(
  source: GitHub,
  project: ProjectSettings,
  features: FeatureSettings[],
  missPulls: number[],
): Promise<ProjectFacts> {
  const github = askingOnce(source);
  const checksOf = refusedOnce(github);
  const { defaultBranch } = await github.repo();
  const [instructionFile, ciWorkflow, upkeep, read] = await Promise.all([
    github.file(project.instructionFile, defaultBranch, false),
    github.file(project.ciWorkflow, defaultBranch, false),
    project.upkeepWorkflow === null ? null : github.scheduledRuns(project.upkeepWorkflow),
    Promise.all(features.map((feature) => readFeature(github, checksOf, defaultBranch, feature))),
  ]);

  // A miss may name a feature's own pull request, which is then already read.
  const known = new Map<number, PullState>(
    read.flatMap((f) => (f.pull ? [[f.pull.number, f.pull.state] as const] : [])),
  );
  const others = [...new Set(missPulls)].filter((number) => !known.has(number));
  const looked = await Promise.all(
    others.map(async (number) => [number, (await github.pull(number))?.state ?? "missing"] as const),
  );

  const byFeature: Record<string, FeatureFacts> = {};
  features.forEach((feature, i) => {
    const facts = read[i];
    if (facts) byFeature[feature.id] = facts;
  });
  return {
    defaultBranch,
    instructionFile: instructionFile !== null,
    ciWorkflow: ciWorkflow !== null,
    upkeep,
    features: byFeature,
    pulls: Object.fromEntries([...known, ...looked]),
  };
}
