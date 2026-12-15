"use client";

import { CircleAlert, TriangleAlert } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatCount, formatDate, formatRunway, formatTime, formatUsd } from "../format";
import type { BalanceData, KeyData, Section } from "../types";

const LINK =
  "rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const never = () => () => {};

/** False on the server and while the browser takes the page over, so both write the same text. */
const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/** When a section's numbers were read (T8): the reader's own time of day once the browser has the page. */
function ReadAt({ at, failed }: { at: string; failed: boolean }) {
  const zone = useInBrowser() ? "local" : "utc";
  return (
    <time
      data-testid="usage-read-at"
      data-time={at}
      dateTime={at}
      className="shrink-0 text-xs text-muted-foreground tabular-nums"
    >
      {failed ? "Tried at" : "Read at"} {formatTime(at, zone)}
    </time>
  );
}

type FrameProps<T> = {
  testid: string;
  title: string;
  /** Not a setup section: the note stands in for those. */
  section: Exclude<Section<T>, { status: "setup" }>;
  /** Extra attributes for a section that was read. */
  attrs?: (data: T) => Record<`data-${string}`, string | number>;
  children: (data: T) => ReactNode;
};

/** One section of the page: its heading, when it was read, and its numbers or why there are none (T7). */
export function SectionFrame<T>({ testid, title, section, attrs, children }: FrameProps<T>) {
  const heading = `${testid}-heading`;
  return (
    <section
      data-testid={testid}
      data-status={section.status}
      aria-labelledby={heading}
      className="flex flex-col gap-3"
      {...(section.status === "ok" ? attrs?.(section.data) : undefined)}
    >
      <div className="flex items-baseline justify-between gap-4 border-b pb-2">
        <h2 id={heading} className="text-base font-semibold">
          {title}
        </h2>
        <ReadAt at={section.readAt} failed={section.status === "error"} />
      </div>
      {section.status === "ok" ? (
        children(section.data)
      ) : (
        <p
          data-testid="usage-error"
          data-code={section.code}
          role="alert"
          className="flex items-start gap-2 text-sm text-destructive"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {section.message}
        </p>
      )}
    </section>
  );
}

const ADD_CREDITS = (
  <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noreferrer" className={LINK}>
    Add credits on OpenRouter
  </a>
);

/** The warning above a low balance, and the stronger one above a balance that is used up (T9). */
function LowBalance({ balance }: { balance: BalanceData }) {
  const empty = balance.level === "empty";
  return (
    <p
      data-testid="usage-low-balance"
      data-level={balance.level}
      role={empty ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        empty
          ? "border-destructive/40 bg-destructive/5 text-destructive"
          : "border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
      )}
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        {empty ? (
          <>
            <strong className="font-semibold">Your credit is used up.</strong> OpenRouter refuses paid calls until there
            is credit again.
          </>
        ) : (
          <>
            <strong className="font-semibold">Your balance is low.</strong> Less than {formatUsd(balance.lowLine)} is
            left, and a long run may stop halfway.
          </>
        )}{" "}
        {ADD_CREDITS}.
      </span>
    </p>
  );
}

/** The account's balance (T3), how long it lasts (T10) and the warnings (T9). */
export function Balance({ balance }: { balance: BalanceData }) {
  return (
    <div className="flex flex-col gap-3">
      {balance.level !== "ok" && <LowBalance balance={balance} />}
      <p className="text-5xl font-semibold tracking-tight">{formatUsd(balance.remaining)}</p>
      <dl className="flex gap-8 text-sm">
        <div>
          <dt className="text-muted-foreground">Credits bought</dt>
          <dd data-testid="usage-balance-bought" data-usd={balance.bought} className="font-medium tabular-nums">
            {formatUsd(balance.bought)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Credits used</dt>
          <dd data-testid="usage-balance-used" data-usd={balance.used} className="font-medium tabular-nums">
            {formatUsd(balance.used)}
          </dd>
        </div>
      </dl>
      {balance.runwayDays !== null && (
        <p data-testid="usage-runway" data-days={balance.runwayDays} className="text-sm text-muted-foreground">
          Lasts <span className="font-medium text-foreground">{formatRunway(balance.runwayDays)}</span> at the pace of
          the last 7 days.
        </p>
      )}
    </div>
  );
}

const WINDOWS = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["total", "All time"],
] as const;

const ROW = "flex flex-wrap gap-x-3 gap-y-1";
const ROW_NAME = "w-44 shrink-0 text-muted-foreground";

/** What the app's own key has spent, and its limit, free requests and expiry (T2). */
export function KeyNumbers({ data }: { data: KeyData }) {
  const { limit, freeRequests } = data;
  const spent = limit && limit.remaining !== null ? limit.usd - limit.remaining : null;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        The key this app calls OpenRouter with,{" "}
        <code data-testid="usage-key-label" className="font-mono text-xs text-foreground">
          {data.label}
        </code>
        . Days, weeks and months are counted in UTC.
      </p>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
        {WINDOWS.map(([window, name]) => {
          const usd = data.spend[window];
          return (
            usd !== null && (
              <div key={window}>
                <dt className="text-sm text-muted-foreground">{name}</dt>
                <dd data-testid={`usage-spend-${window}`} data-usd={usd} className="text-xl font-medium">
                  {formatUsd(usd)}
                </dd>
              </div>
            )
          );
        })}
      </dl>
      <dl className="flex flex-col gap-2 text-sm">
        <div className={ROW}>
          <dt className={ROW_NAME}>Spending limit</dt>
          {limit ? (
            <dd
              data-testid="usage-key-limit"
              data-usd={limit.usd}
              {...(limit.remaining !== null && { "data-remaining": limit.remaining })}
              className="flex min-w-0 flex-col gap-1.5"
            >
              <span>
                {limit.remaining !== null && (
                  <>
                    <span className="font-medium tabular-nums">{formatUsd(limit.remaining)}</span>
                    <span className="text-muted-foreground"> left of </span>
                  </>
                )}
                <span className="font-medium tabular-nums">{formatUsd(limit.usd)}</span>
                <span className="text-muted-foreground">
                  {limit.reset ? `, resets ${limit.reset}` : ", does not reset"}
                </span>
              </span>
              {spent !== null && limit.usd > 0 && (
                <span aria-hidden className="h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-foreground/70"
                    style={{ width: `${Math.min(1, Math.max(0, spent / limit.usd)) * 100}%` }}
                  />
                </span>
              )}
            </dd>
          ) : (
            <dd data-testid="usage-key-limit">No limit</dd>
          )}
        </div>
        {freeRequests && (
          <div className={ROW}>
            <dt className={ROW_NAME}>Free-model requests</dt>
            <dd data-testid="usage-free-requests" data-used={freeRequests.used} data-limit={freeRequests.limit}>
              <span className="font-medium tabular-nums">{formatCount(freeRequests.used)}</span>
              <span className="text-muted-foreground"> of {formatCount(freeRequests.limit)} used today</span>
            </dd>
          </div>
        )}
        {data.expiresAt && (
          <div className={ROW}>
            <dt className={ROW_NAME}>Key expires</dt>
            <dd data-testid="usage-key-expiry">
              <time dateTime={data.expiresAt}>{formatDate(data.expiresAt)}</time>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** Stands in for the balance and the 30 days while there is no management key (T5). */
export function SetupNote() {
  return (
    <section
      data-testid="usage-setup"
      aria-labelledby="usage-setup-heading"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-4 text-sm"
    >
      <h2 id="usage-setup-heading" className="text-base font-semibold">
        Add a management key to see your balance
      </h2>
      <p className="max-w-prose">
        The app&rsquo;s own key can only report what it has spent itself. A management key lets this page read the
        account: the balance, and the last 30 days by day and by model. A read-only one is enough, and it cannot be used
        to call a model.
      </p>
      <ol className="flex list-decimal flex-col gap-1 pl-5">
        <li>
          Create a management key at{" "}
          <a
            href="https://openrouter.ai/settings/management-keys"
            target="_blank"
            rel="noreferrer"
            className={cn(LINK, "text-foreground")}
          >
            openrouter.ai/settings/management-keys
          </a>
          .
        </li>
        <li>
          Set it as <code className="font-mono text-xs">OPENROUTER_MANAGER_KEY</code> in{" "}
          <code className="font-mono text-xs">.env</code>.
        </li>
        <li>Restart the app.</li>
      </ol>
    </section>
  );
}
