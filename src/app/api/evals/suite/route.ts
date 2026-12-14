import { evals } from "@/modules/evals/gate";
import { suiteOutline } from "@/modules/evals/suite";

/** The built-in suite (M1): its groups and the request of every case. */
export const GET = evals.route(() => Response.json(suiteOutline()));
