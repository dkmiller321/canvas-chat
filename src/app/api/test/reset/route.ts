import { env } from "@/lib/env";
import { resetSettings } from "@/lib/settings";
import { resetModules } from "@/modules";

export const dynamic = "force-dynamic";

/** Test-only: wipe every module's data and restore default settings. 404 unless MOCK_LLM=1. */
export async function POST() {
  if (!env().mockLlm) return new Response("Not found", { status: 404 });
  await resetModules();
  await resetSettings();
  return Response.json({ ok: true });
}
