import { describeModules } from "@/modules";

export const dynamic = "force-dynamic";

/** Every module, in sidebar order, with what it adds to chat and whether it is switched on (MOD1, MOD6). */
export function GET() {
  return Response.json(describeModules());
}
