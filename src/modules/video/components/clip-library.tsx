import { Play } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { aspectCss, isPending, STATUS_LABEL } from "../labels";
import type { AspectRatio } from "../presets";
import type { ClipSummary } from "../view";

/**
 * Every clip, newest first (V11), laid out like a contact sheet: one row height, and
 * each frame as wide as its own shape.
 */
export function ClipLibrary({ clips }: { clips: ClipSummary[] }) {
  if (clips.length === 0) {
    return <p className="text-sm text-muted-foreground">No clips yet. The ones you make are kept here.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-6">
      {clips.map((clip) => (
        <li key={clip.id}>
          <Link
            href={`/video/${clip.id}`}
            data-testid="clip-library-item"
            data-clip-id={clip.id}
            data-status={clip.status}
            className="group flex flex-col gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Frame clip={clip} />
            <span className="flex w-0 min-w-full flex-col text-xs">
              <span className="truncate font-medium group-hover:underline">{clip.idea}</span>
              <span className={cn("text-muted-foreground", clip.status === "failed" && "text-destructive")}>
                {STATUS_LABEL[clip.status]}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A clip's still at the row's height. A finished clip carries a play mark, so it is told from a still at a glance. */
function Frame({ clip }: { clip: ClipSummary }) {
  return (
    <span
      style={{ aspectRatio: aspectCss(clip.aspectRatio as AspectRatio) }}
      className={cn(
        "relative block h-44 overflow-hidden rounded-md border bg-muted",
        !clip.stillUrl && isPending(clip.status) && "animate-pulse",
      )}
    >
      {clip.stillUrl ? (
        // A plain <img>: the still is served by this app's own route, at the size it was made.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={clip.stillUrl} alt="" className="size-full object-cover" />
      ) : null}
      {clip.status === "video_ready" ? (
        <span
          aria-hidden
          className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
        >
          <Play className="size-3 fill-current" />
        </span>
      ) : null}
    </span>
  );
}
