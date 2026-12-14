import { generateText } from "ai";
import { z } from "zod";
import { dbArtifacts, getArtifact } from "@/lib/artifacts";
import { env } from "@/lib/env";
import { explainCallError, withDeadline } from "@/lib/llm/call-limits";
import { REWRITE_DEADLINE_MS as DEADLINE_MS, rewriteCall } from "@/modules/chat/llm/calls";
import { getModel } from "@/lib/llm/provider";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  instruction: z.string().trim().min(1).max(2000),
  /** Selected Markdown; null means the whole document. */
  selectedText: z.string().nullable(),
  /** Quick actions run on the cheaper task model (PRD cost control). */
  mode: z.enum(["ask", "quick"]),
  model: z.string(),
});

/** Highlight-to-edit and quick actions (D5, D6) via the rewrite_selection tool. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z
    .string()
    .uuid()
    .safeParse((await params).id);
  const artifact = id.success ? await getArtifact(id.data) : null;
  if (!artifact || artifact.kind === "diagram" || !artifact.currentVersion) {
    return new Response("Not found", { status: 404 });
  }
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { instruction, selectedText, mode, model } = parsed.data;

  const settings = await getSettings();
  const modelId =
    mode === "quick" ? settings.taskModel : env().allowedModels.includes(model) ? model : settings.defaultModel;

  const result = await generateText({
    model: getModel(modelId),
    ...rewriteCall(
      dbArtifacts,
      { id: artifact.id, kind: artifact.kind, content: artifact.currentVersion.content },
      { instruction, selectedText },
    ),
    abortSignal: withDeadline(req.signal, DEADLINE_MS),
  }).catch((error: unknown) => {
    const message = explainCallError(error, DEADLINE_MS);
    if (message) return { error: message } as const;
    throw error;
  });
  if ("error" in result) return Response.json({ error: result.error }, { status: 422 });

  const done = result.steps.flatMap((step) => step.toolResults).find((r) => r.toolName === "rewrite_selection");
  if (done) return Response.json(done.output);
  const failure = result.content.find((p) => p.type === "tool-error");
  if (failure) {
    const message =
      explainCallError(failure.error, DEADLINE_MS) ??
      (failure.error instanceof Error ? failure.error.message : String(failure.error));
    return Response.json({ error: message }, { status: 422 });
  }
  return Response.json({ error: "The model did not return a rewrite. Try again." }, { status: 422 });
}
