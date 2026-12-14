import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { env } from "@/lib/env";
import { cancelRun } from "@/lib/evals/run-manager";
import { clearRuns } from "@/lib/evals/runs";
import { clearLibrary } from "@/lib/library";
import { resetSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Test-only: wipe user data and eval runs, and restore default settings. 404 unless MOCK_LLM=1. */
export async function POST() {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  await db.execute(sql`truncate table artifact_versions, artifacts, messages, conversations restart identity cascade`);
  // Stop a run first, so none of its results land after the tables are emptied.
  await cancelRun();
  await clearRuns();
  await resetSettings();
  await clearLibrary();
  return Response.json({ ok: true });
}
