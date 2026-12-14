import { Evals } from "@/modules/evals/components/evals";
import { env } from "@/lib/env";
import { suiteOutline } from "@/modules/evals/suite";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function EvalsPage() {
  const { defaultModel } = await getSettings();
  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="flex max-w-5xl flex-col gap-8">
        <header>
          <h1 className="mb-1 text-xl font-semibold">Evals</h1>
          <p className="text-sm text-muted-foreground">
            Test a model on this app&rsquo;s own tasks before you switch to it. Runs use built-in documents and
            diagrams: nothing from your chats is sent, and nothing in them is changed.
          </p>
        </header>
        <Evals suite={suiteOutline()} defaultModel={defaultModel} allowedModels={env().allowedModels} />
      </div>
    </div>
  );
}
