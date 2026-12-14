import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { interruptRunning } from "./runs";

describe("interruptRunning", () => {
  // A run executes inside the server process, so at startup nothing can still be running.
  it("marks every run still running at server start as interrupted, and no other", () => {
    const { sql, params } = interruptRunning(drizzle.mock({ schema })).toSQL();
    expect(sql).toBe('update "eval_runs" set "status" = $1, "finished_at" = now() where "eval_runs"."status" = $2');
    expect(params).toEqual(["interrupted", "running"]);
  });
});
