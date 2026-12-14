import type { ClipInput } from "./engine";
import { PICTURE_MAX_BYTES, sniffPictureType } from "./picture";
import { clipRequest } from "./view";

/** Reads the body of POST /api/video/clips: JSON, or a form with an optional picture (V2, V17). */

type Read = { ok: true; input: ClipInput } | { ok: false; error: string };

const refused = (error: string): Read => ({ ok: false, error });

const MAX_MB = PICTURE_MAX_BYTES / (1024 * 1024);

export async function readClipRequest(req: Request): Promise<Read> {
  const isForm = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
  return isForm ? readForm(req) : readFields(await req.json().catch(() => null));
}

function readFields(fields: unknown): Read {
  const parsed = clipRequest.safeParse(fields);
  if (parsed.success) return { ok: true, input: parsed.data };
  return refused(parsed.error.issues[0]?.message ?? "The request is not valid.");
}

async function readForm(req: Request): Promise<Read> {
  const form = await req.formData().catch(() => null);
  if (!form) return refused("The form could not be read.");
  // A field that was not sent is left out, so its default applies.
  const field = (name: string) => form.get(name) ?? undefined;
  const fields = readFields({ idea: field("idea"), aspectRatio: field("aspectRatio"), preset: field("preset") });
  if (!fields.ok) return fields;

  const file = form.get("picture");
  // A browser sends an empty file for a file input that was left empty. It arrives as an
  // empty file or, having no name, as an empty text field.
  if (file === null || file === "" || (file instanceof File && file.size === 0)) return fields;
  if (!(file instanceof File)) return refused("The picture must be sent as a file.");
  if (file.size > PICTURE_MAX_BYTES) return refused(`The picture must be ${MAX_MB} MB or smaller.`);

  const bytes = Buffer.from(await file.arrayBuffer());
  // The type comes from the bytes. The file's name and its declared type are not used (V17).
  const mimeType = sniffPictureType(bytes);
  if (!mimeType) return refused("The picture must be a PNG, JPEG or WebP file.");
  return { ok: true, input: { ...fields.input, picture: { bytes, mimeType } } };
}
