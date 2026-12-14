import { sniffPictureType } from "../picture";
import { ASPECT_RATIOS, type AspectRatio } from "../presets";
import type { ImageProvider, Picture, StillResult } from "../types";
import { type OpenRouterConfig, OpenRouterError, openRouterJson, reportedCost, toDataUrl } from "./client";

/**
 * Stills: POST /api/v1/images with an inline base64 reply. The shapes follow
 * OpenRouter's image generation guide, and are the ones ClipGen proved on real
 * runs (its src/lib/providers/openrouter/image.ts).
 */

// Kept under the worker's 60-second rule (V4), so the adapter gives up before the worker does.
const TIMEOUT_MS = 55_000;
/** A 720p clip needs no more than the smallest common tier, which is also the cheapest. */
const PREFERRED_RESOLUTION = "1K";

/** A reference picture travels in `input_references` as a base64 data URL (the guide's image-to-image form). */
export function buildImageRequest(input: {
  model: string;
  prompt: string;
  aspectRatio: AspectRatio;
  resolution: string | null;
  reference: Picture | null;
}) {
  return {
    model: input.model,
    prompt: input.prompt,
    aspect_ratio: input.aspectRatio,
    ...(input.resolution ? { resolution: input.resolution } : {}),
    ...(input.reference
      ? { input_references: [{ type: "image_url", image_url: { url: toDataUrl(input.reference) } }] }
      : {}),
  };
}

/** Reads `{ data: [{ b64_json, media_type }], usage: { cost } }`. The bytes decide the type. */
export function parseImageResponse(body: unknown): StillResult {
  const first = (body as { data?: { b64_json?: unknown }[] } | null)?.data?.[0];
  if (!first || typeof first.b64_json !== "string" || first.b64_json === "") {
    throw new OpenRouterError(200, "the image response carried no image data");
  }
  const bytes = Buffer.from(first.b64_json, "base64");
  const mimeType = sniffPictureType(bytes);
  if (!mimeType) throw new OpenRouterError(200, "the image is not a PNG, JPEG or WebP file");
  return { bytes, mimeType, costUsd: reportedCost(body) };
}

/** One entry of a model's `supported_parameters`: an enum lists `values`, a range gives `min` and `max`. */
type Capability = { type?: string; values?: unknown[]; min?: number; max?: number };
export type ListedImageModel = { id?: unknown; name?: unknown; supported_parameters?: Record<string, Capability> };

/**
 * Checks one entry of GET /api/v1/images/models against what a clip needs: all three
 * shapes, and a reference image (PRD "Models"). `resolution` is the tier to ask for,
 * or null when the model does not take one.
 */
export function checkImageModel(entry: ListedImageModel): { problem: string | null; resolution: string | null } {
  const id = String(entry.id);
  const problems: string[] = [];
  // A model that lists no aspect ratios cannot be asked for a shape, so it is refused too.
  const ratios = entry.supported_parameters?.aspect_ratio?.values;
  if (!ratios) {
    problems.push(`${id} has no aspect ratio setting, so it cannot be asked for ${ASPECT_RATIOS.join(", ")}.`);
  } else {
    const missing = ASPECT_RATIOS.filter((ratio) => !ratios.includes(ratio));
    if (missing.length > 0) problems.push(`${id} does not offer the aspect ratio ${missing.join(", ")}.`);
  }
  const references = entry.supported_parameters?.input_references;
  if (!references || (references.max ?? 0) < 1) {
    problems.push(`${id} does not accept a reference image, which a picture of your own subject needs.`);
  }
  const tiers = entry.supported_parameters?.resolution?.values;
  return {
    problem: problems.length > 0 ? problems.join(" ") : null,
    resolution: tiers?.includes(PREFERRED_RESOLUTION) ? PREFERRED_RESOLUTION : null,
  };
}

/** One line of an image endpoint's `pricing` list, as the image guide describes it. */
export type ImagePricingLine = { billable?: string; unit?: string; cost_usd?: number; variant?: string };

/**
 * The list price of one still: the plain per-image line, or the line for the resolution
 * tier that is asked for. Token- and megapixel-priced models have no such figure.
 */
export function imageUnitPrice(pricing: readonly ImagePricingLine[], resolution: string | null): number | null {
  const perImage = pricing.filter(
    (line) => line.billable === "output_image" && line.unit === "image" && typeof line.cost_usd === "number",
  );
  const plain = perImage.find((line) => !line.variant);
  const tier = resolution ? perImage.find((line) => line.variant?.toLowerCase() === resolution.toLowerCase()) : null;
  return plain?.cost_usd ?? tier?.cost_usd ?? null;
}

/** Reads `{ endpoints: [{ pricing: [...] }] }`. The first endpoint is the one OpenRouter routes to by default. */
export function parseImagePricing(body: unknown): ImagePricingLine[] {
  const pricing = (body as { endpoints?: { pricing?: unknown }[] } | null)?.endpoints?.[0]?.pricing;
  return Array.isArray(pricing) ? (pricing as ImagePricingLine[]) : [];
}

export function createOpenRouterImage(
  config: OpenRouterConfig & { resolutionFor: (model: string) => Promise<string | null> },
): ImageProvider {
  return {
    async generateStill({ model, imagePrompt, aspectRatio, reference, signal }) {
      const resolution = await config.resolutionFor(model);
      const body = await openRouterJson(config, {
        method: "POST",
        path: "/images",
        body: buildImageRequest({ model, prompt: imagePrompt, aspectRatio, resolution, reference }),
        timeoutMs: TIMEOUT_MS,
        signal,
      });
      return parseImageResponse(body);
    },
  };
}
