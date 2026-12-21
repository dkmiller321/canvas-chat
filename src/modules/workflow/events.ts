import { z } from "zod";
import { pathProblem, problemOf, stageNumber } from "./convention";
import type { StageNo } from "./method";
import type { FeatureSettings, ProjectSettings } from "./types";

/**
 * Events: what the ingest endpoint takes, and what an event stands for. The feature
 * and the stage of an event are worked out when the board is read, from the settings
 * as they are then, so nothing worked out is ever stored (PRD Addendum F, W4 to W6).
 */

/** A body over this many bytes is refused before it is read as JSON. */
export const EVENT_BODY_MAX = 4096;

const FIELDS_RULE = "An event holds project, tool, branch, path, stage and at, and no other field.";
const TOOL_RULE = "The tool is its name, 1 to 100 characters.";
const BRANCH_RULE = "The branch is its name, at most 255 characters, or null.";
const PROJECT_RULE = "The project is its key.";
const AT_RULE = "The time is an ISO time, such as 2026-01-02T03:04:05Z.";
const clean = (value: string) => !value.includes("\0");
/** From 1970 to the year 9999: what the database stores, and no hook's clock is outside it. */
const storable = (value: string) => {
  const ms = Date.parse(value);
  return ms >= 0 && ms <= Date.UTC(9999, 11, 31, 23, 59, 59, 999);
};

/**
 * The body of POST /api/workflow/events. The set of fields is closed: a hook pointed
 * straight at the endpoint sends `tool_input`, with the file's content in it, and is
 * refused whole.
 */
export const eventBody = z.strictObject(
  {
    project: z.string({ error: PROJECT_RULE }).min(1, PROJECT_RULE).max(64, PROJECT_RULE).refine(clean, PROJECT_RULE),
    tool: z.string({ error: TOOL_RULE }).min(1, TOOL_RULE).max(100, TOOL_RULE).refine(clean, TOOL_RULE),
    branch: z.string({ error: BRANCH_RULE }).max(255, BRANCH_RULE).refine(clean, BRANCH_RULE).nullable().optional(),
    path: z
      .string({ error: "The path is text, or null." })
      .superRefine((value, ctx) => {
        const problem = pathProblem(value);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      })
      .nullable()
      .optional(),
    stage: stageNumber.nullable().optional(),
    at: z.iso.datetime({ offset: true, error: AT_RULE }).refine(storable, AT_RULE).optional(),
  },
  { error: (issue) => (issue.code === "unrecognized_keys" ? FIELDS_RULE : "Send the event as a JSON object.") },
);

export type EventBody = z.output<typeof eventBody>;

/** A request's body as text, or null when it is over `max` bytes. Reading stops at the limit. */
async function textUpTo(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Not JSON: the schema then refuses it like any other body that is not an object.
    return null;
  }
}

export type ReadEvent = { ok: true; event: EventBody } | { ok: false; status: 400 | 413; error: string };

/** What the ingest endpoint makes of a request: an event, or why it is refused. Nothing is stored here. */
export async function readEvent(req: Request): Promise<ReadEvent> {
  const text = await textUpTo(req, EVENT_BODY_MAX);
  if (text === null) return { ok: false, status: 413, error: `An event is at most ${EVENT_BODY_MAX} bytes.` };
  const parsed = eventBody.safeParse(parseJson(text));
  if (!parsed.success) return { ok: false, status: 400, error: problemOf(parsed.error) };
  return { ok: true, event: parsed.data };
}

/** What of an event decides its feature and its stage. */
export type EventFields = { branch: string | null; path: string | null; stage: StageNo | null };

/** True when `path` is the file or folder `root`, or anything under it. `src/alpha-two` is not under `src/alpha`. */
export const isAtOrUnder = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

type ProjectFiles = Pick<ProjectSettings, "instructionFile" | "ciWorkflow" | "lessonsFile">;
type FeaturePaths = Pick<FeatureSettings, "specPath" | "testPaths" | "codePaths">;

/**
 * The stage a file belongs to (PRD Addendum F, "What an event reports"). The rules are
 * tried in this order, so a file under both a test path and an implementation path is
 * a test. The project's own files need no feature.
 */
export function stageOfPath(path: string, project: ProjectFiles, feature: FeaturePaths | null): StageNo | null {
  if (feature && path === feature.specPath) return 1;
  if (path === project.instructionFile || path === project.ciWorkflow) return 2;
  if (feature?.testPaths.some((root) => isAtOrUnder(path, root))) return 3;
  if (feature?.codePaths.some((root) => isAtOrUnder(path, root))) return 4;
  if (project.lessonsFile !== null && path === project.lessonsFile) return 7;
  return null;
}

/**
 * The feature an event is shown with on the strip and in the list: the one whose branch
 * the tracked repository was on. When several features share a branch it is the first
 * whose own files hold the path, and otherwise the first of them. What each of them
 * reports is worked out in `reportsOf`.
 */
export function featureOfEvent<F extends FeaturePaths & Pick<FeatureSettings, "branch">>(
  event: Pick<EventFields, "branch" | "path">,
  project: ProjectFiles,
  features: F[],
): F | null {
  if (event.branch === null) return null;
  const onBranch = features.filter((f) => f.branch === event.branch);
  const path = event.path;
  if (onBranch.length > 1 && path !== null) {
    const owner = onBranch.find((f) => [1, 3, 4].includes(stageOfPath(path, project, f) ?? 0));
    if (owner) return owner;
  }
  return onBranch[0] ?? null;
}

/** What an event stands for: its feature, and the stage it was sent with or else the one its file belongs to. */
export function placeEvent<F extends FeaturePaths & Pick<FeatureSettings, "branch">>(
  event: EventFields,
  project: ProjectFiles,
  features: F[],
): { feature: F | null; stage: StageNo | null } {
  const feature = featureOfEvent(event, project, features);
  if (event.stage !== null) return { feature, stage: event.stage };
  return { feature, stage: event.path === null ? null : stageOfPath(event.path, project, feature) };
}

/** Every event of a project with the same branch, path and stage, counted. The board reads the log this way. */
export type EventGroup = EventFields & { count: number; last: Date };

/** How often a stage of a feature was reported, and when last. */
export type Report = { count: number; last: Date };
export type Reports = Map<StageNo, Report>;

/** The stages each feature's events report, by the feature's id. */
export function reportsOf<F extends FeaturePaths & Pick<FeatureSettings, "branch" | "id">>(
  groups: EventGroup[],
  project: ProjectFiles,
  features: F[],
): Map<string, Reports> {
  const byFeature = new Map<string, Reports>();
  for (const group of groups) {
    // Features may share a branch. An event on it is then an event of each of them, and
    // its stage is worked out for each from that feature's own paths: a test run or an
    // edit of the instruction file counts for all, a file of one feature for that one.
    for (const feature of features) {
      if (group.branch === null || feature.branch !== group.branch) continue;
      const stage = group.stage ?? (group.path === null ? null : stageOfPath(group.path, project, feature));
      if (stage === null) continue;
      const reports = byFeature.get(feature.id) ?? new Map<StageNo, Report>();
      const before = reports.get(stage);
      reports.set(stage, {
        count: (before?.count ?? 0) + group.count,
        last: before && before.last > group.last ? before.last : group.last,
      });
      byFeature.set(feature.id, reports);
    }
  }
  return byFeature;
}
