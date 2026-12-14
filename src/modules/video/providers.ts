import { env } from "@/lib/env";
import { createMockProviders } from "./mock/providers";
import { createOpenRouterCatalog } from "./openrouter/catalog";
import { createOpenRouterImage } from "./openrouter/image";
import { createOpenRouterText } from "./openrouter/text";
import { createOpenRouterVideo } from "./openrouter/video";
import type { Providers } from "./types";

// The real providers keep what they learn (the model lists, when a job was last polled),
// so they are made once. On globalThis because Next bundles each route separately.
const holder = globalThis as typeof globalThis & { __videoProviders?: Providers };

function build(): Providers {
  const e = env();
  if (e.mockLlm) return createMockProviders(e.clipSeconds);
  const config = { apiKey: e.openRouterApiKey };
  const catalog = createOpenRouterCatalog({
    ...config,
    clipSeconds: e.clipSeconds,
    clipResolution: e.clipResolution,
  });
  return {
    text: createOpenRouterText({ ...config, clipSeconds: e.clipSeconds }),
    image: createOpenRouterImage({ ...config, resolutionFor: catalog.resolutionFor }),
    video: createOpenRouterVideo({ ...config, muteAudioFor: catalog.muteAudioFor }),
    catalog,
  };
}

/** The text, image and video providers and the model lists: scripted with MOCK_LLM=1, otherwise OpenRouter. */
export function providers(): Providers {
  return (holder.__videoProviders ??= build());
}
