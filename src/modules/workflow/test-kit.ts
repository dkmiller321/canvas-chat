import type { FeatureFacts, ProjectFacts } from "./facts";
import type { StageNo, StageState } from "./method";
import { STAGE_NAME, STAGE_NUMBERS } from "./method";
import type { FeatureSettings, ProjectSettings, StageView } from "./types";

/** Settings and views for the unit tests of this folder. */

export const NOW = new Date("2026-12-21T12:00:00.000Z");
export const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);
export const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

export const project = (over: Partial<ProjectSettings> = {}): ProjectSettings => ({
  id: "p1",
  key: "tracked",
  name: "Tracked",
  repo: "mock/tracked",
  instructionFile: "CLAUDE.md",
  ciWorkflow: ".github/workflows/ci.yml",
  upkeepWorkflow: ".github/workflows/upkeep.yml",
  lessonsFile: "docs/LESSONS.md",
  ...over,
});

export const feature = (key: string, over: Partial<FeatureSettings> = {}): FeatureSettings => ({
  id: `f-${key}`,
  key,
  title: key,
  branch: key,
  specPath: `specs/${key}.md`,
  specMarker: null,
  testPaths: [`tests/${key}`],
  codePaths: [`src/${key}`],
  ...over,
});

/** A feature GitHub knows nothing of. */
export const unknownFeature: FeatureFacts = {
  spec: { found: false, marker: true },
  pull: null,
  branch: null,
  head: null,
  tests: null,
  code: null,
  order: null,
  checks: null,
  reviews: null,
};

/** GitHub's facts for a project whose own two files are there, with what is given for each feature, by its id. */
export const factsOf = (
  features: Record<string, Partial<FeatureFacts>> = {},
  over: Partial<ProjectFacts> = {},
): ProjectFacts => ({
  defaultBranch: "main",
  instructionFile: true,
  ciWorkflow: true,
  upkeep: null,
  features: Object.fromEntries(Object.entries(features).map(([id, own]) => [id, { ...unknownFeature, ...own }])),
  pulls: {},
  ...over,
});

/** Eight stages, not started unless a state is given; `reported` lists the stages an event of the feature reports. */
export function stages(states: Partial<Record<StageNo, StageState>> = {}, reported: StageNo[] = []): StageView[] {
  return STAGE_NUMBERS.map((stage) => ({
    stage,
    name: STAGE_NAME[stage],
    state: states[stage] ?? "not_started",
    reported: reported.includes(stage),
    detail: "A sentence.",
    evidence: null,
  }));
}
