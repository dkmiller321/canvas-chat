import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { VideoRequest } from "./policy";
import { ASPECT_RATIOS, PRESET_VALUES } from "./presets";

/** The Video module's tables (PRD Addendum D, data model). */

export const CLIP_STATUSES = ["still_pending", "still_ready", "video_pending", "video_ready", "failed"] as const;
export const FAILED_STEPS = ["prompts", "still", "video"] as const;

/**
 * One idea taken through to a video. Each change of `status` is one guarded update,
 * so two requests cannot both advance a clip. A clip is not an artifact: it belongs
 * to no conversation and has no versions.
 */
export const clips = pgTable(
  "clips",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    idea: text("idea").notNull(),
    aspectRatio: text("aspect_ratio", { enum: ASPECT_RATIOS }).notNull(),
    preset: text("preset", { enum: PRESET_VALUES }).notNull(),
    status: text("status", { enum: CLIP_STATUSES }).notNull(),
    /** Set on a failed clip. */
    failedStep: text("failed_step", { enum: FAILED_STEPS }),
    error: text("error"),
    imagePrompt: text("image_prompt"),
    motionPrompt: text("motion_prompt"),
    /** The models that made the clip. The video model is set by Animate. */
    imageModel: text("image_model").notNull(),
    videoModel: text("video_model"),
    seconds: integer("seconds").notNull(),
    resolution: text("resolution").notNull(),
    hasPicture: boolean("has_picture").notNull().default(false),
    // File names are made up by the app, never taken from user input.
    pictureFile: text("picture_file"),
    stillFile: text("still_file"),
    stillVersion: integer("still_version").notNull().default(0),
    videoFile: text("video_file"),
    /** When Animate was clicked. Approved clips are animated in this order. */
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("clips_status").on(t.status), index("clips_created").on(t.createdAt)],
);

/** One video job for a clip. A clip gets at most two (V8), and one per attempt number (V9). */
export const clipAttempts = pgTable(
  "clip_attempts",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    clipId: uuid("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    attemptNo: integer("attempt_no").notNull(),
    providerJobId: text("provider_job_id"),
    /** What was sent, without the image bytes. */
    request: jsonb("request").$type<VideoRequest>().notNull(),
    status: text("status", { enum: ["starting", "in_progress", "completed", "failed"] }).notNull(),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("clip_attempts_clip_attempt").on(t.clipId, t.attemptNo),
    check("clip_attempts_attempt_no", sql`${t.attemptNo} in (1, 2)`),
  ],
);

/** One row per billed call. A row outlives its clip, so the 24-hour total stays true after a delete. */
export const mediaSpend = pgTable(
  "media_spend",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    clipId: uuid("clip_id").references(() => clips.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ["text", "image", "video"] }).notNull(),
    model: text("model").notNull(),
    /** Dollars. */
    usd: doublePrecision("usd").notNull(),
    source: text("source", { enum: ["reported", "estimated"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("media_spend_created").on(t.createdAt), index("media_spend_clip").on(t.clipId)],
);
