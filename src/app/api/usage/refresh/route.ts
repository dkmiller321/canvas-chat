import { usageApp } from "@/modules/usage/app";
import { usage } from "@/modules/usage/gate";

export const dynamic = "force-dynamic";

/** Reads every section from OpenRouter again, whatever is kept (T8). */
export const POST = usage.route(async () => Response.json(await usageApp().report({ refresh: true })));
