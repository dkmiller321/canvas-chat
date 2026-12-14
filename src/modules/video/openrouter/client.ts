/**
 * The one place the Video module talks HTTP to OpenRouter. The API key goes into the
 * Authorization header here and nowhere else: never into an error message, a log
 * line or a response. Ported from ClipGen (src/lib/providers/openrouter/client.ts).
 */

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type OpenRouterConfig = {
  apiKey: string;
  /** Injected in unit tests. */
  fetch?: FetchLike;
};

/** A non-2xx reply, or an `error` object in a 200 body. Carries OpenRouter's message, never the key. */
export class OpenRouterError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(`OpenRouter ${status}: ${message}`);
    this.name = "OpenRouterError";
    this.status = status;
  }
}

/** An image as a base64 data URL, the form OpenRouter takes wherever it takes an image URL. */
export function toDataUrl(image: { bytes: Buffer; mimeType: string }): string {
  return `data:${image.mimeType};base64,${image.bytes.toString("base64")}`;
}

const PROVIDER_DETAIL_MAX_CHARS = 300;

/**
 * The upstream provider's own message. OpenRouter's message is often just "Provider
 * returned error"; the reason is in `error.metadata.raw`, usually as a JSON string.
 */
function providerDetail(error: object): string | null {
  const raw = (error as { metadata?: { raw?: unknown } | null }).metadata?.raw;
  if (typeof raw !== "string" || raw === "") return null;
  let detail = raw;
  try {
    const inner = (JSON.parse(raw) as { error?: { message?: unknown } } | null)?.error?.message;
    if (typeof inner === "string" && inner !== "") detail = inner;
  } catch {
    // Not JSON, so the raw text is the detail.
  }
  return detail.slice(0, PROVIDER_DETAIL_MAX_CHARS);
}

/** OpenRouter's error shape is `{ error: { code, message, metadata? } }`; some `error` fields are plain strings. */
export function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as { error: unknown }).error;
    if (typeof error === "string" && error !== "") return error;
    if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
      const detail = providerDetail(error);
      const message = (error as { message: string }).message;
      return detail ? `${message} (${detail})` : message;
    }
  }
  return fallback;
}

/** The cost OpenRouter reports in `usage.cost`, in dollars, or null when the reply carries none. */
export function reportedCost(body: unknown): number | null {
  if (body && typeof body === "object" && "usage" in body) {
    const usage = (body as { usage: unknown }).usage;
    if (usage && typeof usage === "object") {
      const cost = (usage as { cost?: unknown }).cost;
      if (typeof cost === "number" && Number.isFinite(cost) && cost >= 0) return cost;
    }
  }
  return null;
}

type RequestOptions = {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  timeoutMs: number;
  /** Stops the request when the worker is stopped. */
  signal?: AbortSignal;
  /** The model lists are public; no key is sent for them. */
  anonymous?: boolean;
};

async function send(config: OpenRouterConfig, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (!options.anonymous) headers.authorization = `Bearer ${config.apiKey}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const timeout = AbortSignal.timeout(options.timeoutMs);
  const response = await (config.fetch ?? fetch)(`${OPENROUTER_BASE_URL}${options.path}`, {
    method: options.method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new OpenRouterError(response.status, errorMessage(body, response.statusText || "request failed"));
  }
  return response;
}

/** Sends a request and returns the parsed JSON body. Throws OpenRouterError on a non-2xx status. */
export async function openRouterJson(config: OpenRouterConfig, options: RequestOptions): Promise<unknown> {
  const response = await send(config, options);
  return (await response.json()) as unknown;
}

/** Sends a request and returns the raw bytes of the body. */
export async function openRouterBytes(config: OpenRouterConfig, options: RequestOptions): Promise<Buffer> {
  const response = await send(config, options);
  return Buffer.from(await response.arrayBuffer());
}
