/**
 * Which files count as a picture (PRD V17). Pure, and safe to import from client
 * components. Ported from ClipGen (src/lib/orders/picture.ts).
 */

export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type PictureType = (typeof PICTURE_TYPES)[number];

const EXTENSIONS: Record<PictureType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export const pictureExtension = (type: PictureType) => EXTENSIONS[type];

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, i) => bytes[offset + i] === byte);

/** PNG, JPEG or WebP, decided from the file's first bytes and never from its name. */
export function sniffPictureType(bytes: Uint8Array): PictureType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF" <size> "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}
