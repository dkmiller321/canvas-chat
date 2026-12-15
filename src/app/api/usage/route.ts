import { usageApp } from "@/modules/usage/app";
import { usage } from "@/modules/usage/gate";

export const dynamic = "force-dynamic";

/** The balance, the app key's spend and the last 30 days, each read or failed on its own (T2 to T4, T7). */
export const GET = usage.route(async () => Response.json(await usageApp().report()));
