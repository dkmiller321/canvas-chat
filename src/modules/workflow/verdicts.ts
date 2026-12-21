import type { FeatureFacts, ProjectFacts } from "./facts";
import { ago, count, daysBetween, listed } from "./format";
import type { Check, Review } from "./github/client";
import type { StageNo } from "./method";
import type { Evidence, FeatureSettings, Miss, ProjectSettings } from "./types";

/**
 * What GitHub's facts say about each stage of a feature (PRD Addendum F, "How a stage
 * gets its state"). Pure: the facts are read elsewhere and handed in.
 *
 * GitHub either decides a stage (verified, failed or waiting on the owner) or is silent
 * about it. A silent verdict still says what GitHub shows, as a clause the stage's
 * sentence is built from, so "not started" and "reported" both say why they are not more.
 */
export type Verdict =
  | { state: "verified" | "failed" | "waiting"; detail: string; evidence: Evidence | null }
  | { state: null; clause: string; evidence: Evidence | null };

export type VerdictInput = {
  project: ProjectSettings;
  feature: FeatureSettings;
  facts: ProjectFacts;
  /** The feature's misses. */
  misses: Miss[];
  now: Date;
  /** How old the last upkeep run may be (UPKEEP_MAX_AGE_DAYS). */
  upkeepMaxAgeDays: number;
};

const verified = (detail: string, evidence: Evidence | null): Verdict => ({ state: "verified", detail, evidence });
const failed = (detail: string, evidence: Evidence | null): Verdict => ({ state: "failed", detail, evidence });
const waiting = (detail: string, evidence: Evidence | null): Verdict => ({ state: "waiting", detail, evidence });
const silent = (clause: string, evidence: Evidence | null = null): Verdict => ({ state: null, clause, evidence });

/** A name as it is written in a sentence: a path, a branch, a short sha, a check. */
const named = (text: string) => `\`${text}\``;
export const shortSha = (sha: string) => sha.slice(0, 7);
const encoded = (path: string) => path.split("/").map(encodeURIComponent).join("/");

const repoUrl = (repo: string) => `https://github.com/${repo}`;
const fileUrl = (repo: string, branch: string, path: string) =>
  `${repoUrl(repo)}/blob/${encoded(branch)}/${encoded(path)}`;
const isAre = (n: number) => (n === 1 ? "is" : "are");

/** A clause as a sentence of its own. */
export const sentence = (clause: string) => `${clause.charAt(0).toUpperCase()}${clause.slice(1)}.`;

// ---- 1 Specify ----

function specify({ project, feature, facts }: VerdictInput, own: FeatureFacts): Verdict {
  const file = named(feature.specPath);
  const branch = named(facts.defaultBranch);
  if (!own.spec.found) return silent(`${file} is not on ${branch}`);
  const evidence = { label: feature.specPath, url: fileUrl(project.repo, facts.defaultBranch, feature.specPath) };
  if (feature.specMarker === null) return verified(`${file} is on ${branch}.`, evidence);
  const marker = named(feature.specMarker);
  return own.spec.marker
    ? verified(`${file} is on ${branch} and holds the line ${marker}.`, evidence)
    : silent(`${file} is on ${branch} with no line that starts with ${marker}`, evidence);
}

// ---- 2 Prepare ----

function prepare({ project, facts }: VerdictInput): Verdict {
  const branch = named(facts.defaultBranch);
  const evidence = facts.instructionFile
    ? { label: project.instructionFile, url: fileUrl(project.repo, facts.defaultBranch, project.instructionFile) }
    : null;
  const missing = [
    ...(facts.instructionFile ? [] : [project.instructionFile]),
    ...(facts.ciWorkflow ? [] : [project.ciWorkflow]),
  ];
  if (missing.length > 0)
    return silent(`${listed(missing.map(named))} ${isAre(missing.length)} not on ${branch}`, evidence);
  return verified(`${named(project.instructionFile)} and ${named(project.ciWorkflow)} are on ${branch}.`, evidence);
}

// ---- 3 Define done ----

function defineDone({ project }: VerdictInput, own: FeatureFacts): Verdict {
  const { tests, code } = own;
  if (!tests && !code) return silent("no commit touches its test paths or its implementation paths");
  if (!tests && code) {
    return failed(
      `The implementation was first committed in ${named(shortSha(code.sha))}, and there are no tests.`,
      null,
    );
  }
  if (!tests) return silent("no commit touches its test paths");
  const first = named(shortSha(tests.sha));
  const evidence = { label: `Commit ${shortSha(tests.sha)}`, url: `${repoUrl(project.repo)}/commit/${tests.sha}` };
  if (!code)
    return verified(`The tests were first committed in ${first}, and there is no implementation yet.`, evidence);
  const built = named(shortSha(code.sha));
  switch (own.order) {
    case "tests_first":
      return verified(
        `The tests' first commit ${first} came before the implementation's first commit ${built}.`,
        evidence,
      );
    case "code_first":
      return failed(
        `The implementation's first commit ${built} came before the tests' first commit ${first}.`,
        evidence,
      );
    case "same_commit":
      return failed(`The tests and the implementation were first committed together, in ${first}.`, evidence);
    default:
      return failed(
        `The tests' first commit ${first} and the implementation's first commit ${built} are on separate lines of history, so the order cannot be shown.`,
        evidence,
      );
  }
}

// ---- 4 Build ----

function build({ project, feature, facts }: VerdictInput, own: FeatureFacts): Verdict {
  const { pull, branch } = own;
  const name = named(feature.branch);
  const ahead =
    branch && branch.ahead > 0
      ? `${name} is ${count(branch.ahead, "commit")} ahead of ${named(facts.defaultBranch)}${
          branch.latest ? `, the latest "${branch.latest.subject}"` : ""
        }`
      : null;
  if (pull) {
    const became =
      pull.state === "merged" ? "is merged" : pull.state === "open" ? "is open" : "was closed without merging";
    const opened = `pull request ${pull.number} from ${name} ${became}`;
    return verified(sentence(ahead ? `${ahead}, and ${opened}` : opened), {
      label: `Pull request ${pull.number}`,
      url: pull.url,
    });
  }
  if (!branch) return silent(`the branch ${name} is not on GitHub`);
  const evidence = {
    label: `Commits on ${feature.branch}`,
    url: `${repoUrl(project.repo)}/commits/${encoded(feature.branch)}`,
  };
  return ahead
    ? verified(sentence(ahead), evidence)
    : silent(`${name} is not ahead of ${named(facts.defaultBranch)}`, evidence);
}

// ---- 5 Verify ----

const PASSED = new Set(["success", "skipped", "neutral"]);
const FAILED: Record<string, string> = { failure: "failed", cancelled: "was cancelled", timed_out: "timed out" };

/** `test` failed; `lint` and `e2e` timed out. */
function told(checks: Check[], words: (check: Check) => string): string {
  const groups = new Map<string, string[]>();
  for (const check of checks) groups.set(words(check), [...(groups.get(words(check)) ?? []), named(check.name)]);
  return [...groups].map(([word, names]) => `${listed(names)} ${word}`).join("; ");
}

function verify({ project }: VerdictInput, own: FeatureFacts): Verdict {
  if (own.head === null) return silent("it has no commit of its own for checks to run on");
  const commit = named(shortSha(own.head));
  const checks = own.checks ?? [];
  if (checks.length === 0) return silent(`${commit} has no check runs`);
  const evidence = {
    label: `Checks on ${shortSha(own.head)}`,
    url: `${repoUrl(project.repo)}/commit/${own.head}/checks`,
  };

  const done = checks.filter((check) => check.status === "completed");
  const running = checks.filter((check) => check.status !== "completed");
  const passed = done.filter((check) => PASSED.has(check.conclusion ?? ""));
  const broke = done.filter((check) => (check.conclusion ?? "") in FAILED);
  // Completed with a conclusion the table names in neither column: action required, stale, or one GitHub adds later.
  const other = done.filter((check) => !passed.includes(check) && !broke.includes(check));
  const tally = `${passed.length} of ${count(checks.length, "check")} passed on ${commit}`;

  if (broke.length > 0) {
    const rest =
      running.length > 0 ? `; ${listed(running.map((c) => named(c.name)))} ${isAre(running.length)} still running` : "";
    return failed(`${tally}; ${told(broke, (check) => FAILED[check.conclusion ?? ""] ?? "failed")}${rest}.`, evidence);
  }
  if (running.length > 0) {
    return silent(
      `${running.length} of ${count(checks.length, "check")} ${isAre(running.length)} still running on ${commit}: ${listed(running.map((c) => named(c.name)))}`,
      evidence,
    );
  }
  if (other.length > 0) {
    return silent(
      `${tally}, and ${listed(other.map((c) => named(c.name)))} ended with neither a pass nor a failure (${listed([...new Set(other.map((c) => (c.conclusion ?? "no result").replace(/_/g, " ")))])})`,
      evidence,
    );
  }
  const success = passed.filter((check) => check.conclusion === "success").length;
  const skipped = passed.length - success;
  return verified(
    skipped === 0
      ? `${tally}.`
      : `${tally}: ${success} succeeded, and ${skipped} ${skipped === 1 ? "was" : "were"} skipped or neutral.`,
    evidence,
  );
}

// ---- 6 Review ----

/**
 * Each reviewer's latest review that decides something. A comment decides nothing and
 * changes nothing. A dismissed review takes its reviewer's say away: it does not bring an
 * earlier approval back, so nothing is verified on a review someone withdrew from.
 */
export function latestReviews(reviews: Review[]): Map<string, "APPROVED" | "CHANGES_REQUESTED"> {
  const latest = new Map<string, "APPROVED" | "CHANGES_REQUESTED">();
  for (const review of reviews) {
    if (review.state === "APPROVED" || review.state === "CHANGES_REQUESTED") latest.set(review.reviewer, review.state);
    else if (review.state === "DISMISSED") latest.delete(review.reviewer);
  }
  return latest;
}

function review({ feature }: VerdictInput, own: FeatureFacts): Verdict {
  const { pull } = own;
  if (!pull) return silent(`there is no pull request from ${named(feature.branch)}`);
  const evidence = { label: `Pull request ${pull.number}`, url: pull.url };
  const latest = [...latestReviews(own.reviews ?? [])];
  const asking = latest.filter(([, state]) => state === "CHANGES_REQUESTED").map(([reviewer]) => named(reviewer));
  const approving = latest.filter(([, state]) => state === "APPROVED").map(([reviewer]) => named(reviewer));
  if (asking.length > 0) return failed(`${listed(asking)} asked for changes on pull request ${pull.number}.`, evidence);
  if (approving.length > 0) return verified(`${listed(approving)} approved pull request ${pull.number}.`, evidence);
  if (pull.state === "open") return waiting(`Pull request ${pull.number} is open with no approving review.`, evidence);
  return silent(
    `pull request ${pull.number} was ${pull.state === "merged" ? "merged" : "closed"} with no approving review`,
    evidence,
  );
}

// ---- 7 Close loop ----

function closeLoop({ project, facts, misses }: VerdictInput): Verdict | null {
  const evidence = project.lessonsFile
    ? { label: project.lessonsFile, url: fileUrl(project.repo, facts.defaultBranch, project.lessonsFile) }
    : null;
  if (misses.length === 0) return silent("no miss is logged for this feature", evidence);

  const linked = misses.flatMap((miss) => (miss.pr === null ? [] : [miss.pr]));
  // A pull request the read did not cover: the facts are older than the miss, and say nothing of this stage.
  if (linked.some((number) => facts.pulls[number] === undefined)) return null;
  const numbers = (state: "closed" | "missing") => [
    ...new Set(linked.filter((number) => facts.pulls[number] === state)),
  ];
  const closed = numbers("closed");
  const missing = numbers("missing");
  if (closed.length > 0 || missing.length > 0) {
    const parts = [
      ...(closed.length > 0 ? [`pull request ${listed(closed.map(String))} was closed without merging`] : []),
      ...(missing.length > 0 ? [`pull request ${listed(missing.map(String))} is not on GitHub`] : []),
    ];
    return failed(`A miss names a pull request that cannot close it: ${parts.join(", and ")}.`, evidence);
  }
  const open = misses.filter((miss) => miss.pr === null || facts.pulls[miss.pr] !== "merged").length;
  if (open > 0) {
    return waiting(
      `${open} of ${count(misses.length, "miss", "misses")} ${open === 1 ? "has" : "have"} no merged pull request yet.`,
      evidence,
    );
  }
  return verified(
    misses.length === 1
      ? "The miss names a merged pull request."
      : `All ${misses.length} misses name a merged pull request.`,
    evidence,
  );
}

// ---- 8 Maintain ----

function maintain({ project, facts, now, upkeepMaxAgeDays }: VerdictInput): Verdict {
  if (project.upkeepWorkflow === null) return silent("the project names no upkeep workflow");
  const workflow = named(project.upkeepWorkflow);
  if (facts.upkeep === null) return silent(`${workflow} is not a workflow on GitHub`);
  // Newest first: the last run that finished is the first completed one.
  const last = facts.upkeep.find((run) => run.status === "completed");
  if (!last) return silent(`${workflow} has no finished scheduled run`);
  const evidence = { label: "The last scheduled run", url: last.url };
  const started = new Date(last.startedAt);
  if (last.conclusion !== "success") {
    return failed(
      `The last scheduled run of ${workflow}, ${ago(started, now)}, did not succeed (${(last.conclusion ?? "no result").replace(/_/g, " ")}).`,
      evidence,
    );
  }
  if (daysBetween(started, now) > upkeepMaxAgeDays) {
    return failed(
      `The last scheduled run of ${workflow} was ${ago(started, now)}, more than the ${count(upkeepMaxAgeDays, "day")} allowed.`,
      evidence,
    );
  }
  return verified(`The last scheduled run of ${workflow} succeeded ${ago(started, now)}.`, evidence);
}

/**
 * GitHub's verdict on one stage of a feature. Null when the facts do not cover it: the
 * feature was added after the read, or a miss names a pull request the read did not look up.
 */
export function verdictOf(stage: StageNo, input: VerdictInput): Verdict | null {
  // Stages 2 and 8 are facts about the project, the same for every feature of it.
  if (stage === 2) return prepare(input);
  if (stage === 8) return maintain(input);
  if (stage === 7) return closeLoop(input);
  const own = input.facts.features[input.feature.id];
  if (!own) return null;
  switch (stage) {
    case 1:
      return specify(input, own);
    case 3:
      return defineDone(input, own);
    case 4:
      return build(input, own);
    case 5:
      return verify(input, own);
    default:
      return review(input, own);
  }
}
