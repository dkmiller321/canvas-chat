import { lookupModel } from "@/lib/evals/models";

export const dynamic = "force-dynamic";

/** Check a model id before it is tested (M6): is it allowed, can it call tools, what does it cost. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id")?.trim();
  if (!id) return Response.json({ error: "Give a model id." }, { status: 400 });
  const model = await lookupModel(id);
  if (model === "unknown") return Response.json({ error: `There is no model called ${id}.` }, { status: 404 });
  if (model === "unavailable") {
    return Response.json({ error: "OpenRouter's model list could not be loaded. Try again shortly." }, { status: 503 });
  }
  return Response.json(model);
}
