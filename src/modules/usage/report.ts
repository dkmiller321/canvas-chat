import type { ActivityRow, CreditsAnswer, KeyAnswer } from "./account";
import type { ActivityData, BalanceData, BalanceLevel, KeyData, Sums } from "./types";

/** OpenRouter keeps the activity of this many completed UTC days. */
export const ACTIVITY_DAYS = 30;
/** How long the balance lasts is measured against the spend of this many days (PRD T10). */
const RUNWAY_DAYS = 7;

/** Sums of dollars pick up binary noise (50 − 37.66). A millionth of a dollar is far below anything shown. */
const tidy = (usd: number) => Math.round(usd * 1e6) / 1e6;

/** The UTC date `daysAgo` days before `now`, as YYYY-MM-DD. */
export function utcDay(now: Date, daysAgo: number): string {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo);
  return new Date(day).toISOString().slice(0, 10);
}

export function keyData(answer: KeyAnswer): KeyData {
  return {
    label: answer.label,
    spend: { today: answer.usageDaily, week: answer.usageWeekly, month: answer.usageMonthly, total: answer.usage },
    limit:
      answer.limit === null ? null : { usd: answer.limit, remaining: answer.limitRemaining, reset: answer.limitReset },
    freeRequests: answer.freeRequests,
    expiresAt: answer.expiresAt,
  };
}

const NOTHING: Sums = { usd: 0, requests: 0, promptTokens: 0, completionTokens: 0 };

const add = (a: Sums, b: Sums): Sums => ({
  usd: tidy(a.usd + b.usd),
  requests: a.requests + b.requests,
  promptTokens: a.promptTokens + b.promptTokens,
  completionTokens: a.completionTokens + b.completionTokens,
});

/** The 30 completed days before `now`: each day's spend, and each model's sums across days and providers (PRD T4). */
export function activityData(rows: ActivityRow[], now: Date): ActivityData {
  const dates = Array.from({ length: ACTIVITY_DAYS }, (_, i) => utcDay(now, ACTIVITY_DAYS - i));
  const byDay = new Map(dates.map((date) => [date, 0]));
  const byModel = new Map<string, Sums>();
  for (const row of rows) {
    const day = byDay.get(row.date);
    // A row outside the 30 completed days, such as one for today, belongs to no bar and to no sum.
    if (day === undefined) continue;
    byDay.set(row.date, tidy(day + row.usd));
    byModel.set(row.model, add(byModel.get(row.model) ?? NOTHING, row));
  }
  const models = [...byModel]
    .map(([model, sums]) => ({ model, ...sums }))
    .sort((a, b) => b.usd - a.usd || a.model.localeCompare(b.model));
  return {
    from: utcDay(now, ACTIVITY_DAYS),
    to: utcDay(now, 1),
    days: dates.map((date) => ({ date, usd: byDay.get(date) ?? 0 })),
    models,
    total: models.reduce<Sums>(add, NOTHING),
  };
}

/** Zero or below is `empty`: that is when OpenRouter starts refusing calls (PRD T9). */
function levelOf(remaining: number, lowLine: number): BalanceLevel {
  if (remaining <= 0) return "empty";
  return remaining < lowLine ? "low" : "ok";
}

/** Whole days the balance lasts at the average daily spend of the last 7 completed days (PRD T10). */
function runwayDays(remaining: number, activity: ActivityData | null): number | null {
  if (activity === null || remaining <= 0) return null;
  const recent = activity.days.slice(-RUNWAY_DAYS).reduce((sum, day) => sum + day.usd, 0);
  if (recent <= 0) return null;
  // The small addition keeps a whole number of days from landing a day short.
  return Math.floor(remaining / (recent / RUNWAY_DAYS) + 1e-9);
}

/** `activity` is null when the 30 days could not be read. */
export function balanceData(credits: CreditsAnswer, activity: ActivityData | null, lowLine: number): BalanceData {
  const remaining = tidy(credits.bought - credits.used);
  return {
    bought: credits.bought,
    used: credits.used,
    remaining,
    level: levelOf(remaining, lowLine),
    lowLine,
    runwayDays: runwayDays(remaining, activity),
  };
}
