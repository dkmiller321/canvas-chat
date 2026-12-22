"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { GitHubStatus as Status } from "../types";
import { Ago } from "./time";

/** Without a token GitHub is never called (W9): what a token adds, and how to make a read-only one. */
function SetupNote() {
  return (
    <div data-testid="github-setup" role="status" className="max-w-prose rounded-lg border bg-card px-4 py-3 text-sm">
      <p className="mb-1 font-medium">Nothing here is verified yet</p>
      <p className="mb-2 text-muted-foreground">
        The board shows what the hooks report, and a report is the agent&rsquo;s word. With a GitHub token the tracker
        checks each stage against the repository: the spec on the default branch, tests committed before the code, the
        checks of the latest commit, the approving review.
      </p>
      <p className="text-muted-foreground">
        Create a fine-grained, read-only token at{" "}
        <a
          href="https://github.com/settings/personal-access-tokens"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          github.com/settings/personal-access-tokens
        </a>
        . For a public repository, &ldquo;Public repositories&rdquo; access is enough. For a private one, give it read
        access to Contents, Pull requests and Actions. Set it as{" "}
        <code className="font-mono text-[0.92em] text-foreground">GITHUB_TOKEN</code> in the app&rsquo;s environment and
        restart the app. The token stays on the server.
      </p>
    </div>
  );
}

/**
 * GitHub's state for the project (W9, W11, W12): when its facts were read, the note that
 * stands in for them without a token, or why the read failed. Refresh reads again.
 */
export function GitHubStatus({
  github,
  reading,
  onRefresh,
}: {
  github: Status;
  reading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div data-testid="github-status" data-status={github.status} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-muted-foreground">
          {github.status === "ok" && (
            <>
              GitHub&rsquo;s facts were read{" "}
              <Ago data-testid="github-read-at" data-time={github.readAt} at={github.readAt} />.
            </>
          )}
          {github.status === "error" && (
            <>
              The last read of GitHub failed,{" "}
              <Ago data-testid="github-read-at" data-time={github.readAt} at={github.readAt} />. The board shows what
              the hooks report.
            </>
          )}
          {github.status === "setup" && "No GitHub token is set. The board shows what the hooks report."}
          {github.status === "unread" &&
            "GitHub’s facts have not been read since this project changed or the app started. The board shows what the hooks report, and Refresh reads GitHub again."}
        </p>
        <Button data-testid="workflow-refresh" variant="outline" size="sm" disabled={reading} onClick={onRefresh}>
          <RefreshCw aria-hidden className={cn(reading && "animate-spin motion-reduce:animate-none")} />
          Refresh
        </Button>
      </div>
      {github.status === "setup" && <SetupNote />}
      {github.status === "error" && (
        <p
          data-testid="github-error"
          data-code={github.code}
          role="alert"
          className="max-w-prose rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm"
        >
          {github.message}
        </p>
      )}
    </div>
  );
}
