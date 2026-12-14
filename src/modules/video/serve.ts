import { diskMedia, mediaSize, readMediaRange } from "./media";
import { sniffPictureType } from "./picture";
import { parseRange } from "./range";
import type { ClipRow } from "./store";

/** A clip's still and its video as HTTP answers (PRD V10, V11). */

const notFound = () => new Response("Not found", { status: 404 });

/** The current still, with the content type its bytes say it has. 404 when there is none. */
export async function stillResponse(clip: ClipRow | null): Promise<Response> {
  const bytes = clip?.stillFile ? await diskMedia.read(clip.stillFile) : null;
  const type = bytes ? sniffPictureType(bytes) : null;
  if (!bytes || !type) return notFound();
  return new Response(new Uint8Array(bytes), { headers: { "content-type": type, "cache-control": "no-store" } });
}

/**
 * The MP4, only when the clip is `video_ready`. A `Range` header gets 206 with that
 * part, which is how a `<video>` element seeks. `download` sends it as an attachment.
 */
export async function videoResponse(clip: ClipRow | null, range: string | null, download: boolean): Promise<Response> {
  if (!clip || clip.status !== "video_ready" || !clip.videoFile) return notFound();
  const size = await mediaSize(clip.videoFile);
  if (size === null) return notFound();

  const part = parseRange(range, size);
  if (part === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  const { start, end } = part ?? { start: 0, end: size - 1 };
  const bytes = await readMediaRange(clip.videoFile, start, end);
  return new Response(new Uint8Array(bytes), {
    status: part ? 206 : 200,
    headers: {
      "content-type": "video/mp4",
      "content-length": String(bytes.length),
      "accept-ranges": "bytes",
      "cache-control": "no-store",
      ...(part ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
      // The name is made from the clip's id, never from anything the user typed.
      ...(download ? { "content-disposition": `attachment; filename="clip-${clip.id.slice(0, 8)}.mp4"` } : {}),
    },
  });
}
