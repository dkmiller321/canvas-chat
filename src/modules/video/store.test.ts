import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { approveStatement, insertAttemptStatement, requestStillStatement } from "./store";

const db = drizzle.mock({ schema });
const ID = "3f0c7a52-9d1e-4b7a-8a53-0c1d2e3f4a5b";

// What makes one Animate one video job (V9): both steps are single statements that
// the database applies to one caller only.
describe("the guarded statements", () => {
  it("approves a clip only while its still is ready, so a second request changes nothing", () => {
    const { sql, params } = approveStatement(db, ID, "provider/video").toSQL();
    expect(sql).toBe(
      'update "clips" set "status" = $1, "video_model" = $2, "approved_at" = now(), "updated_at" = now() ' +
        'where ("clips"."id" = $3 and "clips"."status" = $4) returning "id"',
    );
    expect(params).toEqual(["video_pending", "provider/video", ID, "still_ready"]);
  });

  it("asks for another still only while the still is ready", () => {
    const { sql, params } = requestStillStatement(db, ID, "provider/image").toSQL();
    expect(sql).toBe(
      'update "clips" set "status" = $1, "image_model" = $2, "updated_at" = now() ' +
        'where ("clips"."id" = $3 and "clips"."status" = $4) returning "id"',
    );
    expect(params).toEqual(["still_pending", "provider/image", ID, "still_ready"]);
  });

  it("records an attempt once: a second insert for the same clip and number is a no-op", () => {
    const request = {
      model: "provider/video",
      prompt: "Slow push-in toward the subject. Snow falls.",
      duration: 5,
      resolution: "720p",
      aspect_ratio: "9:16",
      frame_type: "first_frame",
    } as const;
    const { sql, params } = insertAttemptStatement(db, ID, 1, request).toSQL();
    expect(sql).toContain('insert into "clip_attempts"');
    expect(sql).toContain("on conflict do nothing");
    expect(sql).toContain('returning "id"');
    expect(params).toEqual(expect.arrayContaining([ID, 1, "starting", JSON.stringify(request)]));
  });
});

describe("the tables", () => {
  it("allow a clip two attempts and no more, one for each number", async () => {
    const { clipAttempts } = await import("./schema");
    const { getTableConfig } = await import("drizzle-orm/pg-core");
    const config = getTableConfig(clipAttempts);

    expect(config.indexes.map((i) => [i.config.name, i.config.unique])).toEqual([["clip_attempts_clip_attempt", true]]);
    expect(config.checks.map((c) => c.name)).toEqual(["clip_attempts_attempt_no"]);
  });

  it("keep a spend row when its clip is deleted, and delete the clip's attempts", async () => {
    const { clipAttempts, mediaSpend } = await import("./schema");
    const { getTableConfig } = await import("drizzle-orm/pg-core");

    expect(getTableConfig(mediaSpend).foreignKeys.map((k) => k.onDelete)).toEqual(["set null"]);
    expect(getTableConfig(clipAttempts).foreignKeys.map((k) => k.onDelete)).toEqual(["cascade"]);
  });
});
