import { notFound } from "next/navigation";
import { videoApp } from "@/modules/video/app";
import { ClipView } from "@/modules/video/components/clip-view";
import { videoStatus } from "@/modules/video/models";
import { clipDetail, clipId } from "@/modules/video/view";

export const dynamic = "force-dynamic";

export default async function ClipPage({ params }: { params: Promise<{ id: string }> }) {
  const app = videoApp();
  const id = clipId.safeParse((await params).id);
  const clip = id.success ? await clipDetail(app, id.data) : null;
  if (!clip) notFound();
  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="max-w-5xl">
        <ClipView key={clip.id} clip={clip} status={await videoStatus(app)} />
      </div>
    </div>
  );
}
