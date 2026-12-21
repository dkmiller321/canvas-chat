import type { Report, Reports } from "./events";
import { ago, count } from "./format";
import { STAGE_NAME, STAGE_NUMBERS, type StageNo, type StageState } from "./method";
import type { Evidence, FeatureSettings, Miss, ProjectSettings, StageView } from "./types";

/**
 * The state of each stage of a feature (PRD Addendum F, "How a stage gets its state").
 * A pure function of the settings, the events and the misses.
 */

export type StageInput = {
  project: ProjectSettings;
  feature: FeatureSettings;
  /** The stages this feature's events report. */
  reports: Reports | undefined;
  /** The feature's misses. */
  misses: Miss[];
  now: Date;
};

/**
 * What is known of one stage besides its events. A null state means nothing decides it,
 * and the stage is then reported when an event says so and not started otherwise.
 */
type Judgement = { state: StageState | null; detail: string; evidence: Evidence | null };

const silent = (detail: string): Judgement => ({ state: null, detail, evidence: null });

/** The sentence of a stage that only events speak for. */
const unconfirmed = (report: Report | undefined, now: Date) =>
  report
    ? `${count(report.count, "event")} reported work on this stage, the latest ${ago(report.last, now)}, and GitHub has not confirmed it.`
    : "Nothing has reported this stage yet.";

/** Stage 7 from the owner's own list: a miss with no pull request waits on the owner, whatever GitHub says. */
function closeLoop({ misses, now }: StageInput, report: Report | undefined): Judgement {
  if (misses.length === 0) return silent(report ? unconfirmed(report, now) : "No miss is logged for this feature.");
  const unlinked = misses.filter((miss) => miss.pr === null).length;
  if (unlinked > 0) {
    return {
      state: "waiting",
      detail: `${unlinked} of ${count(misses.length, "miss", "misses")} ${unlinked === 1 ? "has" : "have"} no pull request yet.`,
      evidence: null,
    };
  }
  const every =
    misses.length === 1 ? "The miss names a pull request" : `All ${misses.length} misses name a pull request`;
  return { state: "reported", detail: `${every}, and GitHub has not confirmed a merge.`, evidence: null };
}

function judge(stage: StageNo, input: StageInput, report: Report | undefined): Judgement {
  if (stage === 7) return closeLoop(input, report);
  if (stage === 8 && input.project.upkeepWorkflow === null && !report) {
    return silent("The project names no upkeep workflow.");
  }
  return silent(unconfirmed(report, input.now));
}

/** The eight stages of a feature, in order. */
export function stagesOf(input: StageInput): StageView[] {
  return STAGE_NUMBERS.map((stage) => {
    const report = input.reports?.get(stage);
    const judged = judge(stage, input, report);
    return {
      stage,
      name: STAGE_NAME[stage],
      state: judged.state ?? (report ? "reported" : "not_started"),
      reported: report !== undefined,
      detail: judged.detail,
      evidence: judged.evidence,
    };
  });
}
