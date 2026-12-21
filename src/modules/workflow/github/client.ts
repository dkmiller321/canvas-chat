import type { GitHubErrorCode, PullState } from "../types";

/**
 * What the tracker reads from GitHub (PRD Addendum F, "What GitHub offers"). Two things
 * implement it: the REST client, and the scripted fake of MOCK_LLM=1. Every method only
 * reads. A file, a branch or a pull request that is not there is an answer (null); what
 * stops the whole read is thrown as a `GitHubError`.
 */
export interface GitHub {
  /** The repository. One the token cannot read fails the read with `not_found`. */
  repo(): Promise<{ defaultBranch: string }>;
  /** A file on a branch or at a commit, or null when it is not there. Its text is read only when asked for. */
  file(path: string, ref: string, withText: boolean): Promise<{ text: string | null } | null>;
  /** The first commit that touched a file or anything under a folder, in the history of `ref`. Null when none did. */
  firstCommit(path: string, ref: string): Promise<Commit | null>;
  /** `head` as seen from `base`. Null when either is not on GitHub. */
  compare(base: string, head: string): Promise<Comparison | null>;
  /** The pull request opened from a branch: the open one, or else the newest. */
  pullOf(branch: string): Promise<Pull | null>;
  /** A pull request by its number. */
  pull(number: number): Promise<Pull | null>;
  /** The check runs of a commit, or `refused` when the token may not read them. */
  checks(sha: string): Promise<Check[] | "refused">;
  /** The reviews of a pull request, oldest first. */
  reviews(number: number): Promise<Review[]>;
  /** The newest scheduled runs of a workflow file, newest first. Null when the repository has no such workflow. */
  scheduledRuns(workflowFile: string): Promise<Run[] | null>;
  /** The workflow runs of a commit, read as checks when GitHub refuses its check runs. */
  runsOf(sha: string): Promise<Check[]>;
}

export type Commit = { sha: string; subject: string; date: string };

export type Comparison = {
  /** Where `head` stands against `base`. `ahead` means `base` is an ancestor of `head`. */
  status: "ahead" | "behind" | "identical" | "diverged";
  aheadBy: number;
  /** The newest commit `head` has and `base` does not, when the answer holds it. */
  latest: Commit | null;
};

export type Pull = { number: number; state: PullState; headSha: string; url: string };

/** A check run, or a workflow run read in its place. `conclusion` is set once `status` is `completed`. */
export type Check = { name: string; status: string; conclusion: string | null };

export type Review = { reviewer: string; state: string };

export type Run = { status: string; conclusion: string | null; startedAt: string; url: string };

/** A read that failed as a whole. Its message is written by the app and never quotes GitHub or the token. */
export class GitHubError extends Error {
  constructor(
    readonly code: GitHubErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

/** The app's own sentences for each failure (W11). */
export const failure = {
  tokenRejected: () =>
    new GitHubError(
      "token_rejected",
      "GitHub rejected the token. Create a new read-only token and set GITHUB_TOKEN to it.",
    ),
  notFound: (repo: string) =>
    new GitHubError(
      "not_found",
      `GitHub has no repository ${repo} that the token can read. Check the name, and that the token covers this repository.`,
    ),
  rateLimited: () =>
    new GitHubError("rate_limited", "GitHub's rate limit is used up for now. Try Refresh again in a while."),
  unreachable: () =>
    new GitHubError("unreachable", "GitHub did not answer. Check the connection, then try Refresh again."),
  unexpected: (what: string) =>
    new GitHubError("provider_error", `GitHub answered in a way the tracker did not expect (${what}).`),
};

/** Where the tracker gets its GitHub from: whether there is a token, and a client for one repository. */
export type GitHubSource = {
  hasToken(): boolean;
  client(repo: string): GitHub;
};
