import { z } from "zod";
import type { VideoDeps } from "./deps";
import { clipFilesOnDisk, readClipPicture } from "./media";
import { mockSubmissions } from "./mock/providers";
import { sniffPictureType } from "./picture";
import { stopWorker } from "./worker";

/** What the test-only routes under /api/test/video do (docs/E2E_TESTS.md §7.1). */

export const spendRequest = z.object({
  usd: z.number().positive(),
  hoursAgo: z.number().min(0).default(0),
});

/** One spend row of kind `video`, dated `hoursAgo` hours in the past. */
export async function addTestSpend(deps: VideoDeps, { usd, hoursAgo }: z.infer<typeof spendRequest>) {
  await deps.store.addSpend({
    clipId: null,
    kind: "video",
    model: "test",
    cost: { usd, source: "reported" },
    createdAt: new Date(deps.now().getTime() - hoursAgo * 60 * 60 * 1000),
  });
}

/** Stops the worker, discards what it holds in memory, and starts it again, as a server restart would. */
export async function restartWorker(deps: VideoDeps) {
  await stopWorker();
  deps.wake();
}

/** What a spec cannot see through the API: the mock's job count, the spend rows and the files on disk. */
export async function inspectClip(deps: VideoDeps, id: string) {
  const [spend, files, picture] = await Promise.all([deps.store.spendOf(id), clipFilesOnDisk(id), readClipPicture(id)]);
  return {
    submissions: mockSubmissions(id),
    spend: spend.map(({ kind, model, usd, source }) => ({ kind, model, usd, source })),
    files,
    pictureType: picture ? sniffPictureType(picture) : null,
  };
}
