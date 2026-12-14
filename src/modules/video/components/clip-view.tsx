"use client";

import { ArrowLeft, Download, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fitsUnderCap, formatUsd } from "../cost";
import { failureHeading, frameCss, isPending, moveLabel, shapeLabel, showUsd, statusSentence } from "../labels";
import type { VideoStatus } from "../models";
import type { ClipDetail } from "../view";
import { errorOf, loadClip, loadStatus, postJson } from "./api";
import { CapMessage, SpendMeter } from "./spend";

/** How often a clip is read again while a step is running. */
const POLL_MS = 700;

type Props = { clip: ClipDetail; status: VideoStatus };

/** One clip: its still or its video, what can be done next, and what it took to make (V5 to V10, V15). */
export function ClipView({ clip: initialClip, status: initialStatus }: Props) {
  const router = useRouter();
  const [clip, setClip] = useState(initialClip);
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const id = clip.id;
  const pending = isPending(clip.status);

  // Only the answer to the newest request is shown, so a slow one cannot bring an older state back.
  const newest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++newest.current;
    const next = await loadClip(id);
    if (next && request === newest.current) setClip(next);
  }, [id]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, reload]);

  // Each step that finishes has been paid for, so the spend is read again.
  useEffect(() => {
    let stale = false;
    void loadStatus().then((next) => {
      if (next && !stale) setStatus(next);
    });
    return () => {
      stale = true;
    };
  }, [clip.status, clip.stillVersion]);

  async function act(action: "regenerate" | "animate") {
    setBusy(true);
    setActionError(null);
    const res = await postJson(`/api/video/clips/${id}/${action}`);
    if (!res.ok) setActionError(await errorOf(res, "That could not be started."));
    await reload();
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm("Delete this clip? Its still and its video are removed for good.")) return;
    setBusy(true);
    const res = await fetch(`/api/video/clips/${id}`, { method: "DELETE" });
    if (res.ok) return router.push("/video");
    setActionError(await errorOf(res, "The clip could not be deleted."));
    setBusy(false);
  }

  const { spend, estimates } = status;
  const stillOverCap = !fitsUnderCap(spend.last24h, estimates.still, spend.cap);
  const clipOverCap = !fitsUnderCap(spend.last24h, estimates.clip, spend.cap);
  const ready = clip.status === "still_ready";

  return (
    <article data-testid="clip-view" data-clip-id={id} data-status={clip.status} className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link
          href="/video"
          className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> All clips
        </Link>
        <h1 className="text-xl font-semibold text-balance">{clip.idea}</h1>
        <p className="text-sm text-muted-foreground">
          {shapeLabel(clip.aspectRatio)} {clip.aspectRatio}, {moveLabel(clip.preset).toLowerCase()}, {clip.seconds}{" "}
          seconds at {clip.resolution}
          {clip.hasPicture ? ", from your picture" : null}
        </p>
      </header>

      {/* The picture keeps its shape and takes the room it needs; what can be done sits beside it. */}
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <div
          style={frameCss(clip.aspectRatio)}
          className="min-w-0 self-center overflow-hidden rounded-lg border bg-muted lg:self-start"
        >
          {clip.status === "video_ready" && clip.videoUrl ? (
            <video
              data-testid="clip-player"
              controls
              playsInline
              loop
              src={clip.videoUrl}
              poster={clip.stillUrl ?? undefined}
              className="size-full bg-black object-contain"
            />
          ) : clip.stillUrl ? (
            // A plain <img>: the still is served by this app's own route, at the size it was made.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              data-testid="clip-still"
              data-version={clip.stillVersion}
              src={clip.stillUrl}
              alt={`Still for: ${clip.idea}`}
              className={cn("size-full object-contain", pending && "opacity-60")}
            />
          ) : (
            <div
              className={cn(
                "flex size-full items-center justify-center p-4 text-center text-sm text-muted-foreground",
                pending && "animate-pulse bg-foreground/5",
              )}
            >
              {pending ? null : "No still was made."}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-6 lg:w-96 lg:flex-none">
          <section aria-label="Status" className="flex flex-col gap-3">
            <p data-testid="clip-status" aria-live="polite" className="text-sm font-medium">
              {statusSentence(clip)}
            </p>

            {clip.status === "failed" ? (
              <div
                data-testid="clip-error"
                data-step={clip.failedStep ?? ""}
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
              >
                <p className="font-medium">{failureHeading(clip.failedStep)}</p>
                <p className="mt-1 break-words text-muted-foreground">{clip.error}</p>
              </div>
            ) : null}

            {ready ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="clip-animate"
                    data-usd={estimates.clip ?? ""}
                    disabled={busy || clipOverCap}
                    onClick={() => void act("animate")}
                  >
                    {estimates.clip === null ? "Animate" : `Animate for ${formatUsd(estimates.clip)}`}
                  </Button>
                  <Button
                    data-testid="clip-regenerate"
                    variant="outline"
                    disabled={busy || stillOverCap}
                    onClick={() => void act("regenerate")}
                  >
                    <RefreshCw /> Try another still
                    {estimates.still === null ? null : (
                      <span className="text-muted-foreground">{formatUsd(estimates.still)}</span>
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Animating turns this still into a {clip.seconds}-second clip. It is the step that costs the most, and
                  it starts only when you ask for it.
                </p>
                {clipOverCap || stillOverCap ? (
                  <CapMessage what={stillOverCap ? "Another still or a clip" : "A clip"} spend={spend} />
                ) : null}
              </div>
            ) : null}

            {clip.status === "video_ready" && clip.videoUrl ? (
              <a
                data-testid="clip-download"
                href={`${clip.videoUrl}?download=1`}
                download
                className={cn(buttonVariants(), "w-fit")}
              >
                <Download /> Download the MP4
              </a>
            ) : null}

            {actionError ? (
              <p role="alert" className="text-sm text-destructive">
                {actionError}
              </p>
            ) : null}

            {clip.attempts.some((a) => a.status === "failed") && clip.status !== "failed" ? (
              <p className="text-xs text-muted-foreground">
                The first attempt failed ({clip.attempts[0]?.error}), so the video was made a second time.
              </p>
            ) : null}
          </section>

          <SpendMeter spend={spend} />

          <Details clip={clip} />

          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Link
              data-testid="clip-start-again"
              href={`/video?from=${id}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Start again from this idea
            </Link>
            <Button
              data-testid="clip-delete"
              variant="ghost"
              disabled={busy || pending}
              title={pending ? "A clip cannot be deleted while a step is running." : undefined}
              onClick={() => void remove()}
            >
              <Trash2 /> Delete
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** The prompts, the models and what each step cost. */
function Details({ clip }: { clip: ClipDetail }) {
  const term = "text-xs text-muted-foreground";
  return (
    <section aria-label="Details" className="flex flex-col gap-4 text-sm">
      <dl className="flex flex-col gap-3">
        <div>
          <dt className={term}>Image prompt</dt>
          <dd data-testid="clip-image-prompt">{clip.imagePrompt ?? "Not written yet."}</dd>
        </div>
        <div>
          <dt className={term}>Motion prompt</dt>
          <dd data-testid="clip-motion-prompt">{clip.motionPrompt ?? "Not written yet."}</dd>
        </div>
        <div>
          <dt className={term}>Models</dt>
          <dd data-testid="clip-models" className="font-mono text-xs">
            <span className="block">Still: {clip.imageModel}</span>
            <span className="block">
              Video: {clip.videoModel ?? (clip.status === "failed" ? "none" : "chosen when you animate")}
            </span>
          </dd>
        </div>
      </dl>
      <table data-testid="clip-costs" data-total={clip.cost.total} className="w-full max-w-xs tabular-nums">
        <caption className={cn(term, "mb-1 text-left")}>Cost so far</caption>
        <tbody>
          <CostRow label="Prompts" usd={clip.cost.text} />
          <CostRow label="Stills" usd={clip.cost.image} />
          <CostRow label="Video" usd={clip.cost.video} />
          <tr className="border-t font-medium">
            <th scope="row" className="py-1 text-left font-medium">
              Total
            </th>
            <td className="py-1 text-right">{showUsd(clip.cost.total)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function CostRow({ label, usd }: { label: string; usd: number }) {
  return (
    <tr>
      <th scope="row" className="py-0.5 text-left font-normal text-muted-foreground">
        {label}
      </th>
      <td className="py-0.5 text-right">{showUsd(usd)}</td>
    </tr>
  );
}
