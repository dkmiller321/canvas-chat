import { cn } from "@/lib/utils";
import { formatCount, formatDay, formatUsd } from "../format";
import type { ActivityData } from "../types";
import { DayChart } from "./day-chart";

const CELL = "px-3 py-2";
const NUMBER = cn(CELL, "text-right tabular-nums");

/** The last 30 days: a bar for each day, the same days as a table, and the spend by model (T4). */
export function Activity({ activity }: { activity: ActivityData }) {
  const range = `${formatDay(activity.from)} to ${formatDay(activity.to)}`;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        Every key on the account, {range}. Days are counted in UTC, and today is added once it is over.
      </p>
      {activity.models.length === 0 ? (
        <p data-testid="usage-activity-empty" className="text-sm">
          Nothing was used in these 30 days.
        </p>
      ) : (
        <>
          {activity.total.usd > 0 ? (
            <div className="flex flex-col gap-2">
              <DayChart days={activity.days} />
              <DaysTable days={activity.days} />
            </div>
          ) : (
            <p className="text-sm">Nothing was charged in these 30 days.</p>
          )}
          <ModelTable models={activity.models} total={activity.total} />
        </>
      )}
    </div>
  );
}

/** The chart's numbers as text, for a reader who cannot use the chart. Closed until asked for. */
function DaysTable({ days }: { days: ActivityData["days"] }) {
  return (
    <details className="ml-12 text-sm">
      <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        Show the days as a table
      </summary>
      <div className="mt-2 w-fit overflow-hidden rounded-md border">
        <table className="border-collapse text-sm">
          <caption className="sr-only">Spend of each day, newest first</caption>
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th scope="col" className={cn(CELL, "font-medium")}>
                Day
              </th>
              <th scope="col" className={cn(NUMBER, "font-medium")}>
                Spend
              </th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.date} className="border-b last:border-b-0">
                <th scope="row" className={cn(CELL, "py-1 text-left font-normal")}>
                  {formatDay(day.date)}
                </th>
                <td className={cn(NUMBER, "py-1")}>{formatUsd(day.usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function ModelTable({ models, total }: Pick<ActivityData, "models" | "total">) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Spend of the last 30 days by model, highest cost first</caption>
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <th scope="col" className={cn(CELL, "font-medium")}>
              Model
            </th>
            {["Cost", "Requests", "Tokens in", "Tokens out"].map((heading) => (
              <th key={heading} scope="col" className={cn(NUMBER, "font-medium")}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {models.map((model) => (
            <tr
              key={model.model}
              data-testid="usage-model-row"
              data-model={model.model}
              data-usd={model.usd}
              data-requests={model.requests}
              className="border-b"
            >
              <th scope="row" className={cn(CELL, "text-left font-mono text-xs font-normal")}>
                {model.model}
              </th>
              <td className={NUMBER}>{formatUsd(model.usd)}</td>
              <td className={NUMBER}>{formatCount(model.requests)}</td>
              <td className={NUMBER}>{formatCount(model.promptTokens)}</td>
              <td className={NUMBER}>{formatCount(model.completionTokens)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr data-testid="usage-activity-total" data-usd={total.usd} className="font-medium">
            <th scope="row" className={cn(CELL, "text-left font-medium")}>
              Total
            </th>
            <td className={NUMBER}>{formatUsd(total.usd)}</td>
            <td className={NUMBER}>{formatCount(total.requests)}</td>
            <td className={NUMBER}>{formatCount(total.promptTokens)}</td>
            <td className={NUMBER}>{formatCount(total.completionTokens)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
