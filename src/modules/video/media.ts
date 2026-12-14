import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

/**
 * Stills, pictures and clips on disk under MEDIA_DIR (PRD data model). Every file
 * name is made up here from the clip's id, which the database made: no part of a name
 * comes from user input. Adapted from ClipGen (src/lib/media.ts).
 */

export type MediaKind = "still" | "video" | "picture";

/** What the engine needs from media storage. */
export type MediaStore = {
  write(name: string, bytes: Buffer): Promise<void>;
  /** The file's bytes, or null when it is not there. */
  read(name: string): Promise<Buffer | null>;
  remove(name: string): Promise<void>;
};

/** A new name for one of a clip's files. Each write gets its own, so a discarded result never replaces a kept one. */
export const mediaName = (clipId: string, kind: MediaKind, extension: string) =>
  `${clipId}-${kind}-${randomUUID().slice(0, 8)}.${extension}`;

async function mediaDir(): Promise<string> {
  const dir = path.resolve(env().mediaDir);
  await mkdir(dir, { recursive: true });
  return dir;
}

// basename: a stored name can never point outside the media folder.
const mediaPath = async (name: string) => path.join(await mediaDir(), path.basename(name));

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

export const diskMedia: MediaStore = {
  async write(name, bytes) {
    await writeFile(await mediaPath(name), bytes);
  },
  async read(name) {
    return readFile(await mediaPath(name)).catch((error: unknown) => {
      if (missing(error)) return null;
      throw error;
    });
  },
  async remove(name) {
    await rm(await mediaPath(name), { force: true });
  },
};

/** The file's size in bytes, or null when it is not there. */
export async function mediaSize(name: string): Promise<number | null> {
  const stats = await stat(await mediaPath(name)).catch((error: unknown) => {
    if (missing(error)) return null;
    throw error;
  });
  return stats ? stats.size : null;
}

/** The bytes from `start` to `end`, both included. */
export async function readMediaRange(name: string, start: number, end: number): Promise<Buffer> {
  const file = await open(await mediaPath(name), "r");
  try {
    const buffer = Buffer.alloc(end - start + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** The names of a clip's files that are on disk, by kind. */
async function clipFileNames(clipId: string): Promise<Record<MediaKind, string[]>> {
  const names = (await readdir(await mediaDir())).filter((name) => name.startsWith(`${clipId}-`));
  const of = (kind: MediaKind) => names.filter((name) => name.startsWith(`${clipId}-${kind}-`));
  return { still: of("still"), video: of("video"), picture: of("picture") };
}

/** Which of a clip's files are on disk. Works for a deleted clip too. */
export async function clipFilesOnDisk(clipId: string): Promise<Record<MediaKind, boolean>> {
  const names = await clipFileNames(clipId);
  return { still: names.still.length > 0, video: names.video.length > 0, picture: names.picture.length > 0 };
}

/** The bytes of a clip's stored picture, or null when it has none. */
export async function readClipPicture(clipId: string): Promise<Buffer | null> {
  const [name] = (await clipFileNames(clipId)).picture;
  return name ? diskMedia.read(name) : null;
}

/** Removes every file of one clip, and nothing else in the folder. */
export async function removeClipFiles(clipId: string): Promise<void> {
  const names = await clipFileNames(clipId);
  for (const name of [...names.still, ...names.video, ...names.picture]) await diskMedia.remove(name);
}
