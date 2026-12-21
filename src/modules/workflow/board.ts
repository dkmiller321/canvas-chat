import { attentionOf, columnOf } from "./column";
import { placeEvent, reportsOf, type EventGroup } from "./events";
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
  github: GitHubStatus;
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

/** A miss as the board shows it. Without GitHub's facts, whether its pull request is merged is not known. */
function missView({ featureId: _featureId, ...miss }: StoredMiss, repo: string): MissView {
  return {
    ...miss,
    state: miss.pr === null ? "open" : "unknown",
    url: miss.pr === null ? null : pullUrl(repo, miss.pr),
  };
}

export function buildBoard(input: BoardInput): Board {
  const { project, features, github, now } = input;
  const reports = reportsOf(input.groups, project, features);

  const views: FeatureView[] = features.map((feature) => {
    const own = input.misses.filter((miss) => miss.featureId === feature.id);
    const stages = stagesOf({ project, feature, reports: reports.get(feature.id), misses: own, now });
    const misses = own.map((miss) => missView(miss, project.repo));
    const merged = false;
    return {
      ...feature,
      currentStage: columnOf({ stages, merged, misses }),
      merged,
      pr: null,
      attention: attentionOf(stages),
      stages,
      misses,
    };
  });

  return {
    project: { ...project, defaultBranch: null },
    github,
    live: liveOf(input),
    features: views,
    metrics: metricsOf(
      views.flatMap((view) => view.misses),
      false,
    ),
  };
}
