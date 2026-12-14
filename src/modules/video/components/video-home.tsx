"use client";

import { useCallback, useEffect, useState } from "react";
import { isPending } from "../labels";
import type { ModelsInUse, VideoStatus } from "../models";
import type { ClipSummary } from "../view";
import { loadClips, loadStatus } from "./api";
import { ClipForm, type ClipDraft } from "./clip-form";
import { ClipLibrary } from "./clip-library";
import { ModelPicker } from "./model-picker";
import { SpendMeter } from "./spend";

type Props = { status: VideoStatus; models: ModelsInUse; clips: ClipSummary[]; draft: ClipDraft };

/** How often the library is read again while a clip in it is still being made. */
const LIBRARY_POLL_MS = 2000;

/** The Video page: a new clip, and the clips made so far. */
export function VideoHome({ status: initialStatus, models: initialModels, clips: initialClips, draft }: Props) {
  const [status, setStatus] = useState(initialStatus);
  const [models, setModels] = useState(initialModels);
  const [clips, setClips] = useState(initialClips);

  const refreshStatus = useCallback(async () => {
    const next = await loadStatus();
    if (next) setStatus(next);
  }, []);
  const refreshClips = useCallback(async () => {
    const next = await loadClips();
    if (next) setClips(next);
  }, []);

  // The page may be shown again from the router's memory, after clips were made or finished elsewhere.
  useEffect(() => {
    void refreshStatus();
    void refreshClips();
  }, [refreshStatus, refreshClips]);

  const waiting = clips.some((clip) => isPending(clip.status));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void refreshClips(), LIBRARY_POLL_MS);
    return () => {
      clearInterval(timer);
      // A clip that finished has been paid for.
      void refreshStatus();
    };
  }, [waiting, refreshClips, refreshStatus]);

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="video-new-clip" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="video-new-clip" className="text-base font-semibold">
            New clip
          </h2>
          <SpendMeter spend={status.spend} />
        </div>
        {status.ready ? (
          <ClipForm status={status} initial={draft} onStale={refreshStatus} />
        ) : (
          <Setup problems={status.problems} />
        )}
      </section>

      <section aria-labelledby="video-models" className="flex flex-col gap-3">
        <div>
          <h2 id="video-models" className="text-base font-semibold">
            Models
          </h2>
          <p className="text-sm text-muted-foreground">
            A switch applies to the next still or video. A clip in progress keeps the model it started with.
          </p>
        </div>
        <ModelPicker
          models={models}
          seconds={status.clip.seconds}
          onChanged={(next) => {
            setModels(next);
            // The prices on the page, and whether clips can be made at all, follow the models.
            void refreshStatus();
          }}
        />
      </section>

      <section aria-labelledby="video-library" className="flex flex-col gap-4">
        <h2 id="video-library" className="text-base font-semibold">
          Your clips
        </h2>
        <ClipLibrary clips={clips} />
      </section>
    </div>
  );
}

/** Shown in place of the form while nothing can be generated (V14). */
function Setup({ problems }: { problems: string[] }) {
  return (
    <div data-testid="video-setup" role="status" className="flex flex-col gap-3 rounded-lg border bg-card p-5 text-sm">
      <p className="font-medium">Clips cannot be made yet.</p>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Choose the models under Models below, or set IMAGE_MODEL and VIDEO_MODEL in .env and restart the app.
      </p>
    </div>
  );
}
