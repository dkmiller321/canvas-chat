import { usageApp } from "@/modules/usage/app";
import { UsageView } from "@/modules/usage/components/usage-view";

export const dynamic = "force-dynamic";

/** Reads the report on the server, so the keys and the calls to OpenRouter never reach the browser (T6, T8). */
export default async function UsagePage() {
  return <UsageView initial={await usageApp().report()} />;
}
