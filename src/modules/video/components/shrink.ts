import { fitWithin, PICTURE_MAX_SIDE, sniffPictureType } from "../picture";

/** Why a chosen file cannot be used as the reference picture. */
export const NOT_A_PICTURE = "That file is not a picture. Choose a PNG, JPEG or WebP file.";

const JPEG_QUALITY = 0.9;

/**
 * The picture as it will be sent (PRD "Reference picture"): no side longer than 1536
 * pixels, re-encoded as JPEG. Drawing it again also drops camera metadata such as
 * location. Null when the file is not a PNG, JPEG or WebP picture.
 */
export async function shrinkPicture(file: File): Promise<Blob | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (sniffPictureType(head) === null) return null;
  // A file can start like a picture and still not be one.
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;

  const { width, height } = fitWithin(bitmap.width, bitmap.height, PICTURE_MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // JPEG has no transparency, so a see-through picture gets a white ground, not a black one.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
}
