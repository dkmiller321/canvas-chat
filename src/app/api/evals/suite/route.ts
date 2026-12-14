import { suiteOutline } from "@/lib/evals/suite";

/** The built-in suite (M1): its groups and the request of every case. */
export function GET() {
  return Response.json(suiteOutline());
}
