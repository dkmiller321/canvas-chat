import { videoApp } from "@/modules/video/app";
import { VideoHome } from "@/modules/video/components/video-home";
import { modelsInUse, videoStatus } from "@/modules/video/models";
import { DEFAULT_ASPECT_RATIO, DEFAULT_PRESET } from "@/modules/video/presets";
import { clipId, clipSummary } from "@/modules/video/view";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ from?: string | string[] }> };

export default async function VideoPage({ searchParams }: Props) {
  const app = videoApp();
  // "Start again" opens this page with the clip to refill the form from.
  const from = clipId.safeParse((await searchParams).from);
  const [status, models, clips, source] = await Promise.all([
    videoStatus(app),
    modelsInUse(app),
    app.store.listClips(),
    from.success ? app.store.getClip(from.data) : null,
  ]);
  const draft = source
    ? { idea: source.idea, aspectRatio: source.aspectRatio, preset: source.preset, hadPicture: source.hasPicture }
    : { idea: "", aspectRatio: DEFAULT_ASPECT_RATIO, preset: DEFAULT_PRESET };

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="flex max-w-4xl flex-col gap-8">
        <header>
          <h1 className="mb-1 text-xl font-semibold">Video</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            Describe a short clip. You get a still first, and it is animated only when you approve it, so you see what
            you are paying for before the costly step.
          </p>
        </header>
        <VideoHome
          key={source?.id ?? "new"}
          status={status}
          models={models}
          clips={clips.map(clipSummary)}
          draft={draft}
        />
      </div>
    </div>
  );
}
