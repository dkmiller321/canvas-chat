import { STAGE_NAME } from "../method";
import type { Metrics } from "../types";
import { MissChart, MissTable } from "./miss-chart";

/**
 * One of the four counts, written as it is said: "2 loops closed". `null` is a count
 * that GitHub's facts are needed for while they are missing.
 */
function Count({ testId, value, one, many }: { testId: string; value: number | null; one: string; many: string }) {
  return (
    <div
      data-testid={testId}
      data-value={value ?? "unknown"}
      className="flex flex-row-reverse items-baseline justify-end gap-1.5"
    >
      <dt className="text-sm text-muted-foreground">{value === 1 ? one : many}</dt>
      <dd className="text-lg font-semibold tabular-nums">
        {value ?? (
          <span className="text-muted-foreground" title="Not known">
            <span aria-hidden>&ndash;</span>
            <span className="sr-only">not known</span>
          </span>
        )}
      </dd>
    </div>
  );
}

/**
 * The loop metrics of a project (W17): how many misses are logged, how many of them a
 * merged pull request has closed, by a rule or by a test, and which stage lets most
 * through. The chart's numbers are also in a table.
 */
export function MetricsView({ metrics }: { metrics: Metrics }) {
  const { misses, closed, rules, tests, byStage, mostMissed } = metrics;
  const most = mostMissed === null ? null : byStage.find((row) => row.stage === mostMissed);
  return (
    <section aria-labelledby="loop-metrics" className="flex flex-col gap-4">
      <div>
        <h2 id="loop-metrics" className="text-base font-semibold">
          Loop metrics
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          A miss closes its loop when the pull request that adds its test or its rule is merged.
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-1">
        <Count testId="metric-misses" value={misses} one="miss logged" many="misses logged" />
        <Count testId="metric-closed" value={closed} one="loop closed" many="loops closed" />
        <Count testId="metric-rules" value={rules} one="rule added" many="rules added" />
        <Count testId="metric-tests" value={tests} one="test added" many="tests added" />
      </dl>
      {closed === null && misses > 0 && (
        <p className="max-w-prose text-sm text-muted-foreground">
          Loops closed, rules and tests are counted from merged pull requests, so they are not known until GitHub is
          read.
        </p>
      )}
      {misses === 0 ? (
        <p data-testid="metrics-empty" className="max-w-prose text-sm text-muted-foreground">
          No miss is logged yet. Open a feature&rsquo;s card to log one, and the stage that should have caught it gets a
          bar here.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {most && mostMissed !== null && (
            <p data-testid="metric-most-missed" data-stage={mostMissed} className="text-sm">
              <span className="font-medium">{STAGE_NAME[mostMissed]}</span> lets the most through: {most.misses} of{" "}
              {misses === 1 ? "the 1 miss" : `the ${misses} misses`}.
            </p>
          )}
          <MissChart byStage={byStage} mostMissed={mostMissed} />
          <MissTable byStage={byStage} />
        </div>
      )}
    </section>
  );
}
