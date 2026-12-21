import { attentionOf, columnOf } from "./column";
import { placeEvent, reportsOf, type EventGroup } from "./events";
import type { ProjectFacts } from "./facts";
import type { Facts } from "./keep";
import { STAGE_NAME, type StageNo } from "./method";
import { metricsOf } from "./metrics";
import { stagesOf } from "./states";
import type {
  Board,
  FeatureSettings,
  FeatureView,
  GitHubStatus,
  ListedEvent,
  Live,
  LiveEvent,
  Miss,
  MissView,
  ProjectSettings,
} from "./types";

/** The board of one project (docs/E2E_TESTS.md §9.2), put together from its rows. Pure. */

/** The strip says "Active" while the newest event arrived within this long. */
export const ACTIVE_MS = 120_000;
/** How many events the strip can open. */
export const RECENT_EVENTS = 10;

/** An event as it is stored. */
export type StoredEvent = {
  id: number;
  tool: string;
  path: string | null;
  branch: string | null;
  stage: StageNo | null;
  at: Date;
  receivedAt: Date;
};

export type StoredMiss = Miss & { featureId: string };

export type BoardInput = {
  project: ProjectSettings;
  /** In the order they were added. */
  features: FeatureSettings[];
  /** The whole event log, grouped. */
  groups: EventGroup[];
  /** The newest events, newest first. */
  recent: StoredEvent[];
  /** Every miss of the project, oldest first. */
  misses: StoredMiss[];
  /** What is kept of GitHub's facts for the project: a read, or why there is none. */
  github: Facts;
  /** How old the last upkeep run may be (UPKEEP_MAX_AGE_DAYS). */
  upkeepMaxAgeDays: number;
  now: Date;
};

export const pullUrl = (repo: string, number: number) => `https://github.com/${repo}/pull/${number}`;

function liveEvent(event: StoredEvent, project: ProjectSettings, features: FeatureSettings[]): LiveEvent {
  const { feature, stage } = placeEvent(event, project, features);
  return {
    id: String(event.id),
    tool: event.tool,
    path: event.path,
    branch: event.branch,
    stage,
    stageName: stage === null ? null : STAGE_NAME[stage],
    feature: feature ? { key: feature.key, title: feature.title } : null,
    at: event.at.toISOString(),
  };
}

/** The project's events as GET …/events lists them. */
export function listedEvents(
  events: StoredEvent[],
  project: ProjectSettings,
  features: FeatureSettings[],
): ListedEvent[] {
  return events.map((event) => {
    const { feature, stage } = placeEvent(event, project, features);
    return {
      id: String(event.id),
      tool: event.tool,
      path: event.path,
      branch: event.branch,
      stage,
      feature: feature?.key ?? null,
      at: event.at.toISOString(),
    };
  });
}

function liveOf({ recent, project, features, now }: BoardInput): Live {
  const events = recent.slice(0, RECENT_EVENTS).map((event) => liveEvent(event, project, features));
  const newest = recent[0];
  return {
    active: newest !== undefined && now.getTime() - newest.receivedAt.getTime() < ACTIVE_MS,
    last: events[0] ?? null,
    recent: events,
  };
}

/**
 * A miss as the board shows it. Its loop is closed once GitHub shows its pull request
 * merged. Without GitHub's facts, whether a named pull request is merged is not known.
 */
function missView({ featureId: _featureId, ...miss }: StoredMiss, repo: string, facts: ProjectFacts | null): MissView {
  if (miss.pr === null) return { ...miss, state: "open", url: null };
  const pull = facts?.pulls[miss.pr];
  return {
    ...miss,
    state: pull === undefined ? "unknown" : pull === "merged" ? "closed" : "open",
    url: pullUrl(repo, miss.pr),
  };
}

/** GitHub's state as the board carries it: when the facts were read, or why there are none. */
function statusOf(github: Facts): GitHubStatus {
  if (github.status === "ok") return { status: "ok", readAt: github.readAt.toISOString() };
  if (github.status === "error") {
    return { status: "error", readAt: github.readAt.toISOString(), code: github.code, message: github.message };
  }
  return { status: github.status };
}

export function buildBoard(input: BoardInput): Board {
  const { project, features, now } = input;
  // A failed read leaves no facts: the board then shows what the events and the misses say.
  const facts = input.github.status === "ok" ? input.github.facts : null;
  const github = facts ? { facts, upkeepMaxAgeDays: input.upkeepMaxAgeDays } : null;
  const reports = reportsOf(input.groups, project, features);

  const views: FeatureView[] = features.map((feature) => {
    const own = input.misses.filter((miss) => miss.featureId === feature.id);
    const stages = stagesOf({ project, feature, reports: reports.get(feature.id), misses: own, github, now });
    const misses = own.map((miss) => missView(miss, project.repo, facts));
    const pull = facts?.features[feature.id]?.pull ?? null;
    const merged = pull?.state === "merged";
    return {
      ...feature,
      currentStage: columnOf({ stages, merged, misses }),
      merged,
      pr: pull ? { number: pull.number, state: pull.state, url: pull.url } : null,
      attention: attentionOf(stages),
      stages,
      misses,
    };
  });

  return {
    project: { ...project, defaultBranch: facts?.defaultBranch ?? null },
    github: statusOf(input.github),
    live: liveOf(input),
    features: views,
    metrics: metricsOf(
      views.flatMap((view) => view.misses),
      facts !== null,
    ),
  };
}
