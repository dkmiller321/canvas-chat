import type { StageNo, StageState } from "./method";

/** The shapes of the Workflow API (docs/E2E_TESTS.md §9.2). The page reads the same ones. */

/** A tracked project's settings: the repository, and the files every feature of it shares. */
export type ProjectSettings = {
  id: string;
  key: string;
  name: string;
  repo: string;
  instructionFile: string;
  ciWorkflow: string;
  upkeepWorkflow: string | null;
  lessonsFile: string | null;
};

/** A feature's settings: what ties it to its spec, its tests, its implementation and its branch. */
export type FeatureSettings = {
  id: string;
  key: string;
  title: string;
  branch: string;
  specPath: string;
  specMarker: string | null;
  testPaths: string[];
  codePaths: string[];
};

export type MissFix = "test" | "rule";

/** A miss as the owner logged it. */
export type Miss = { id: string; what: string; stage: StageNo; fix: MissFix; pr: number | null };

/** `closed` once GitHub shows the pull request merged; `unknown` when it names one and GitHub's facts are missing. */
export type MissState = "open" | "closed" | "unknown";
export type MissView = Miss & { state: MissState; url: string | null };

/** The page on GitHub that shows a stage's fact. */
export type Evidence = { label: string; url: string };

export type StageView = {
  stage: StageNo;
  name: string;
  state: StageState;
  /** True when an event of the feature reports the stage, whatever `state` is. */
  reported: boolean;
  /** One sentence that says why the stage is in its state. */
  detail: string;
  evidence: Evidence | null;
};

export type PullState = "open" | "merged" | "closed";

export type FeatureView = FeatureSettings & {
  /** The column the card is in. */
  currentStage: StageNo;
  merged: boolean;
  pr: { number: number; state: PullState; url: string } | null;
  attention: { failed: number; waiting: number };
  stages: StageView[];
  misses: MissView[];
};

/** An event on the strip. */
export type LiveEvent = {
  id: string;
  tool: string;
  path: string | null;
  branch: string | null;
  stage: StageNo | null;
  stageName: string | null;
  feature: { key: string; title: string } | null;
  at: string;
};

/** An event in the project's list. */
export type ListedEvent = {
  id: string;
  tool: string;
  path: string | null;
  branch: string | null;
  stage: StageNo | null;
  feature: string | null;
  at: string;
};

export type Live = { active: boolean; last: LiveEvent | null; recent: LiveEvent[] };

export type GitHubErrorCode = "token_rejected" | "not_found" | "rate_limited" | "unreachable" | "provider_error";

/** Where GitHub's facts for a project stand. `setup` means there is no token; `unread` that nothing is kept. */
export type GitHubStatus =
  | { status: "ok"; readAt: string }
  | { status: "setup" }
  | { status: "unread" }
  | { status: "error"; readAt: string; code: GitHubErrorCode; message: string };

export type Metrics = {
  misses: number;
  /** The misses whose pull request is merged. Null, like the next two, while GitHub's facts are missing. */
  closed: number | null;
  rules: number | null;
  tests: number | null;
  byStage: { stage: StageNo; name: string; misses: number }[];
  /** The stage with the most misses, the earliest of them on a tie; null when there are none. */
  mostMissed: StageNo | null;
};

export type Board = {
  project: ProjectSettings & { defaultBranch: string | null };
  github: GitHubStatus;
  live: Live;
  features: FeatureView[];
  metrics: Metrics;
};
