import type { UsageReport } from "../types";

/** Has the server read every section from OpenRouter again. Null when the app's own server refused or did not answer. */
export async function refreshUsage(): Promise<UsageReport | null> {
  const res = await fetch("/api/usage/refresh", { method: "POST" }).catch(() => null);
  return res?.ok ? ((await res.json()) as UsageReport) : null;
}
