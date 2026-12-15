"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UsageReport } from "../types";
import { Activity } from "./activity";
import { refreshUsage } from "./api";
import { Balance, KeyNumbers, SectionFrame, SetupNote } from "./sections";
import { UsageShell } from "./shell";

/** The Usage page. It opens with the report the server read (T8) and reads again only on Refresh: it does not poll. */
export function UsageView({ initial }: { initial: UsageReport }) {
  const [report, setReport] = useState(initial);
  const [reading, setReading] = useState(false);
  const [refused, setRefused] = useState(false);

  async function refresh() {
    setReading(true);
    const fresh = await refreshUsage();
    if (fresh) setReport(fresh);
    setRefused(fresh === null);
    setReading(false);
  }

  const { key, balance, activity } = report;
  return (
    <UsageShell
      action={
        <Button data-testid="usage-refresh" variant="outline" size="sm" disabled={reading} onClick={refresh}>
          <RefreshCw aria-hidden className={cn(reading && "animate-spin motion-reduce:animate-none")} />
          Refresh
        </Button>
      }
    >
      {refused && (
        <p role="alert" className="text-sm text-destructive">
          The app&rsquo;s server did not answer, so these are the numbers from before. Check that it is running, then
          try Refresh again.
        </p>
      )}
      {/* While reading, the old numbers stay in place, dimmed: nothing jumps. */}
      <div aria-busy={reading} className={cn("flex flex-col gap-10 transition-opacity", reading && "opacity-60")}>
        {balance.status !== "setup" && (
          <SectionFrame
            testid="usage-balance"
            title="Balance"
            section={balance}
            attrs={(data) => ({ "data-usd": data.remaining })}
          >
            {(data) => <Balance balance={data} />}
          </SectionFrame>
        )}
        {key.status !== "setup" && (
          <SectionFrame testid="usage-key" title="This app’s key" section={key}>
            {(data) => <KeyNumbers data={data} />}
          </SectionFrame>
        )}
        {activity.status !== "setup" && (
          <SectionFrame testid="usage-activity" title="Last 30 days" section={activity}>
            {(data) => <Activity activity={data} />}
          </SectionFrame>
        )}
        {(balance.status === "setup" || activity.status === "setup") && <SetupNote />}
      </div>
    </UsageShell>
  );
}
