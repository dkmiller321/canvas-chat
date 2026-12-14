import { and, asc, desc, eq, gt, inArray, notInArray, sql } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import type { Cost, SpendKind } from "./cost";
import type { VideoRequest } from "./policy";
import type { AspectRatio, Preset } from "./presets";
import { clipAttempts, clips, mediaSpend, type FAILED_STEPS } from "./schema";

/** Storage for clips, their video attempts and the spend rows (PRD Addendum D, data model). */

export type ClipRow = typeof clips.$inferSelect;
export type ClipStatus = ClipRow["status"];
export type FailedStep = (typeof FAILED_STEPS)[number];
export type AttemptRow = Pick<
  typeof clipAttempts.$inferSelect,
  "attemptNo" | "status" | "providerJobId" | "error" | "startedAt"
>;
export type SpendRow = { kind: SpendKind; model: string; usd: number; source: Cost["source"]; createdAt: Date };
export type NewClip = {
  /** Given when the clip's picture was stored before the row, under this id. */
  id?: string;
  pictureFile?: string;
  idea: string;
  aspectRatio: AspectRatio;
  preset: Preset;
  imageModel: string;
  seconds: number;
  resolution: string;
};
export type NewSpend = { clipId: string | null; kind: SpendKind; model: string; cost: Cost; createdAt?: Date };

const PENDING: ClipStatus[] = ["still_pending", "video_pending"];
const OPEN_ATTEMPT = ["starting", "in_progress"] as const;

/**
 * What the engine and the worker need from clip storage. The app passes `dbClips`;
 * unit tests pass an in-memory store. A method that changes a clip's status is one
 * guarded update and answers whether it applied, so two callers cannot both advance
 * a clip (V9).
 */
export type ClipStore = {
  insertClip(clip: NewClip): Promise<ClipRow>;
  getClip(id: string): Promise<ClipRow | null>;
  /** Every clip, newest first. */
  listClips(): Promise<ClipRow[]>;
  /** The clips the worker drives: approved clips in the order they were approved, then clips waiting for a still. */
  listPending(): Promise<ClipRow[]>;
  /** A clip's video attempts, oldest first. */
  listAttempts(clipId: string): Promise<AttemptRow[]>;
  /** Video jobs in flight, over all clips. */
  countOpenAttempts(): Promise<number>;
  /** A clip's spend rows, oldest first. */
  spendOf(clipId: string): Promise<SpendRow[]>;
  /** Dollars spent after `from`, over all clips, deleted ones included. */
  spentSince(from: Date): Promise<number>;
  addSpend(row: NewSpend): Promise<void>;

  /** While the still is pending. */
  storePrompts(id: string, imagePrompt: string, motionPrompt: string): Promise<boolean>;
  /** `still_pending` → `still_ready`, only for the still that was asked for (`version` follows the last one). */
  completeStill(id: string, version: number, file: string): Promise<boolean>;
  /** `from` → `failed`. */
  failClip(id: string, from: ClipStatus, step: FailedStep, error: string): Promise<boolean>;
  /** `still_ready` → `still_pending`: another still, on the image model now in use. */
  requestStill(id: string, imageModel: string): Promise<boolean>;
  /** `still_ready` → `video_pending`: Animate was clicked. */
  approve(id: string, videoModel: string): Promise<boolean>;
  /** A new attempt in `starting`. False when the clip already has an attempt with this number. */
  insertAttempt(clipId: string, attemptNo: number, request: VideoRequest): Promise<boolean>;
  /** `starting` → `in_progress`, with the provider's job id. */
  markAttemptStarted(clipId: string, attemptNo: number, jobId: string): Promise<void>;
  /** An open attempt → `failed`. */
  failAttempt(clipId: string, attemptNo: number, error: string): Promise<void>;
  /** The attempt → `completed`, the clip → `video_ready`, and the call's cost, together. */
  completeVideo(clipId: string, attemptNo: number, file: string, spend: NewSpend | null): Promise<boolean>;
  /** Deletes a clip that no step is running on. Its attempts go with it; its spend rows stay. */
  deleteClip(id: string): Promise<ClipRow | "missing" | "busy">;
};

const applied = (rows: unknown[]) => rows.length > 0;
const touch = { updatedAt: sql`now()` };

/** `still_ready` → `still_pending`. Returns the statement; the caller runs it. */
export function requestStillStatement(d: Pick<Db, "update">, id: string, imageModel: string) {
  return d
    .update(clips)
    .set({ status: "still_pending", imageModel, ...touch })
    .where(and(eq(clips.id, id), eq(clips.status, "still_ready")))
    .returning({ id: clips.id });
}

/** `still_ready` → `video_pending`. Of two requests at the same moment, one finds the clip still `still_ready`. */
export function approveStatement(d: Pick<Db, "update">, id: string, videoModel: string) {
  return d
    .update(clips)
    .set({ status: "video_pending", videoModel, approvedAt: sql`now()`, ...touch })
    .where(and(eq(clips.id, id), eq(clips.status, "still_ready")))
    .returning({ id: clips.id });
}

/** A new attempt. The unique index on (clip, attempt number) makes a second insert a no-op. */
export function insertAttemptStatement(
  d: Pick<Db, "insert">,
  clipId: string,
  attemptNo: number,
  request: VideoRequest,
) {
  return d
    .insert(clipAttempts)
    .values({ clipId, attemptNo, request, status: "starting" })
    .onConflictDoNothing()
    .returning({ id: clipAttempts.id });
}

const spendValues = (row: NewSpend) => ({
  clipId: row.clipId,
  kind: row.kind,
  model: row.model,
  usd: row.cost.usd,
  source: row.cost.source,
  ...(row.createdAt ? { createdAt: row.createdAt } : {}),
});

export const dbClips: ClipStore = {
  async insertClip(clip) {
    const [row] = await db
      .insert(clips)
      .values({ ...clip, hasPicture: clip.pictureFile !== undefined, status: "still_pending" })
      .returning();
    if (!row) throw new Error("The clip was not saved");
    return row;
  },
  async getClip(id) {
    const [row] = await db.select().from(clips).where(eq(clips.id, id));
    return row ?? null;
  },
  listClips: () => db.select().from(clips).orderBy(desc(clips.createdAt)),
  listPending: () =>
    db
      .select()
      .from(clips)
      .where(inArray(clips.status, PENDING))
      .orderBy(sql`${clips.approvedAt} asc nulls last`, asc(clips.createdAt)),
  listAttempts: (clipId) =>
    db
      .select({
        attemptNo: clipAttempts.attemptNo,
        status: clipAttempts.status,
        providerJobId: clipAttempts.providerJobId,
        error: clipAttempts.error,
        startedAt: clipAttempts.startedAt,
      })
      .from(clipAttempts)
      .where(eq(clipAttempts.clipId, clipId))
      .orderBy(asc(clipAttempts.attemptNo)),
  async countOpenAttempts() {
    const [row] = await db
      .select({ open: sql<number>`count(*)::int` })
      .from(clipAttempts)
      .where(inArray(clipAttempts.status, OPEN_ATTEMPT));
    return row?.open ?? 0;
  },
  spendOf: (clipId) =>
    db
      .select({
        kind: mediaSpend.kind,
        model: mediaSpend.model,
        usd: mediaSpend.usd,
        source: mediaSpend.source,
        createdAt: mediaSpend.createdAt,
      })
      .from(mediaSpend)
      .where(eq(mediaSpend.clipId, clipId))
      .orderBy(asc(mediaSpend.createdAt)),
  async spentSince(from) {
    const [row] = await db
      .select({ usd: sql<number>`coalesce(sum(${mediaSpend.usd}), 0)::float8` })
      .from(mediaSpend)
      .where(gt(mediaSpend.createdAt, from));
    return row?.usd ?? 0;
  },
  async addSpend(row) {
    await db.insert(mediaSpend).values(spendValues(row));
  },

  async storePrompts(id, imagePrompt, motionPrompt) {
    const rows = await db
      .update(clips)
      .set({ imagePrompt, motionPrompt, ...touch })
      .where(and(eq(clips.id, id), eq(clips.status, "still_pending")))
      .returning({ id: clips.id });
    return applied(rows);
  },
  async completeStill(id, version, file) {
    const rows = await db
      .update(clips)
      .set({ status: "still_ready", stillFile: file, stillVersion: version, ...touch })
      .where(and(eq(clips.id, id), eq(clips.status, "still_pending"), eq(clips.stillVersion, version - 1)))
      .returning({ id: clips.id });
    return applied(rows);
  },
  async failClip(id, from, step, error) {
    const rows = await db
      .update(clips)
      .set({ status: "failed", failedStep: step, error, ...touch })
      .where(and(eq(clips.id, id), eq(clips.status, from)))
      .returning({ id: clips.id });
    return applied(rows);
  },
  requestStill: async (id, imageModel) => applied(await requestStillStatement(db, id, imageModel)),
  approve: async (id, videoModel) => applied(await approveStatement(db, id, videoModel)),
  insertAttempt: async (clipId, attemptNo, request) =>
    applied(await insertAttemptStatement(db, clipId, attemptNo, request)),
  async markAttemptStarted(clipId, attemptNo, jobId) {
    await db
      .update(clipAttempts)
      .set({ status: "in_progress", providerJobId: jobId })
      .where(
        and(
          eq(clipAttempts.clipId, clipId),
          eq(clipAttempts.attemptNo, attemptNo),
          eq(clipAttempts.status, "starting"),
        ),
      );
  },
  async failAttempt(clipId, attemptNo, error) {
    await db
      .update(clipAttempts)
      .set({ status: "failed", error, finishedAt: sql`now()` })
      .where(
        and(
          eq(clipAttempts.clipId, clipId),
          eq(clipAttempts.attemptNo, attemptNo),
          inArray(clipAttempts.status, OPEN_ATTEMPT),
        ),
      );
  },
  completeVideo: (clipId, attemptNo, file, spend) =>
    db.transaction(async (tx) => {
      const done = await tx
        .update(clipAttempts)
        .set({ status: "completed", finishedAt: sql`now()` })
        .where(
          and(
            eq(clipAttempts.clipId, clipId),
            eq(clipAttempts.attemptNo, attemptNo),
            eq(clipAttempts.status, "in_progress"),
          ),
        )
        .returning({ id: clipAttempts.id });
      if (!applied(done)) return false;
      await tx
        .update(clips)
        .set({ status: "video_ready", videoFile: file, ...touch })
        .where(and(eq(clips.id, clipId), eq(clips.status, "video_pending")));
      if (spend) await tx.insert(mediaSpend).values(spendValues(spend));
      return true;
    }),
  async deleteClip(id) {
    const [row] = await db
      .delete(clips)
      .where(and(eq(clips.id, id), notInArray(clips.status, PENDING)))
      .returning();
    if (row) return row;
    return (await this.getClip(id)) ? "busy" : "missing";
  },
};

/** Test reset: every clip with its attempts, and every spend row. Returns the ids of the clips removed. */
export async function clearClips(): Promise<string[]> {
  const removed = await db.delete(clips).returning({ id: clips.id });
  await db.delete(mediaSpend);
  return removed.map((row) => row.id);
}
