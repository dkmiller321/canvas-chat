import { SUITE, SUITE_VERSION } from "@/lib/evals/suite";

/** The built-in suite (M1): its groups and the request of every case. Checks and answers stay on the server. */
export function GET() {
  return Response.json({
    version: SUITE_VERSION,
    groups: SUITE.map((g) => ({
      id: g.id,
      name: g.name,
      role: g.role,
      cases: g.cases.map((c) => ({ id: c.id, request: c.request })),
    })),
  });
}
