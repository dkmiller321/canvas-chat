import { formatUsd } from "../cost";
import type { VideoStatus } from "../models";

/** The spend of the last 24 hours against the cap (V12). */
export function SpendMeter({ spend }: { spend: VideoStatus["spend"] }) {
  const share = spend.cap > 0 ? Math.min(1, spend.last24h / spend.cap) : 1;
  return (
    <div
      data-testid="video-spend"
      data-spent={spend.last24h}
      data-cap={spend.cap}
      className="flex flex-col gap-1.5 text-sm"
    >
      <p>
        <span className="font-medium tabular-nums">{formatUsd(spend.last24h)}</span>
        <span className="text-muted-foreground"> spent in the last 24 hours, of a cap of </span>
        <span className="font-medium tabular-nums">{formatUsd(spend.cap)}</span>
      </p>
      <div aria-hidden className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-foreground/70" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** Shown while a step on the page would pass the cap. */
export function CapMessage({ what, spend }: { what: string; spend: VideoStatus["spend"] }) {
  return (
    <p data-testid="video-cap-message" role="status" className="text-sm text-destructive">
      {what} would pass your spending cap of {formatUsd(spend.cap)} for 24 hours. It frees up as earlier spending passes
      the 24-hour mark, or raise VIDEO_DAILY_CAP_USD in .env.
    </p>
  );
}
