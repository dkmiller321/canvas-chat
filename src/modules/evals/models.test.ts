import { afterEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ mockLlm: true, allowedModels: ["mock/alpha", "mock/beta"] }));
vi.mock("@/lib/env", () => ({ env: () => settings }));

/** A fresh copy of the module, so each test starts with an empty model-list cache. */
async function catalogue() {
  vi.resetModules();
  return import("./models");
}

const LIST = {
  data: [
    {
      id: "acme/tools",
      pricing: { prompt: "0.000001", completion: "0.000005" },
      supported_parameters: ["tools", "temperature"],
    },
    { id: "acme/plain", pricing: { prompt: "0", completion: "0" }, supported_parameters: ["temperature"] },
    { id: "acme/router", pricing: { prompt: "-1", completion: "-1" }, supported_parameters: ["tools"] },
  ],
};
const respond = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(settings, { mockLlm: true, allowedModels: ["mock/alpha", "mock/beta"] });
});

describe("priceOf", () => {
  it("turns OpenRouter's dollars per token into dollars per million tokens", async () => {
    const { priceOf } = await catalogue();
    expect(priceOf({ prompt: "0.000001", completion: "0.000005" })).toEqual({ input: 1, output: 5 });
    expect(priceOf({ prompt: "0", completion: "0" })).toEqual({ input: 0, output: 0 });
  });

  it("is unknown for a missing or variable price", async () => {
    const { priceOf } = await catalogue();
    expect(priceOf(undefined)).toBeNull();
    expect(priceOf({ prompt: "0.000001" })).toBeNull();
    expect(priceOf({ prompt: "-1", completion: "-1" })).toBeNull();
  });
});

describe("lookupModel with the mock model", () => {
  it("answers from the fixed list and fetches nothing", async () => {
    const fetch = respond(LIST);
    vi.stubGlobal("fetch", fetch);
    const { lookupModel } = await catalogue();

    expect(await lookupModel("mock/alpha")).toEqual({
      id: "mock/alpha",
      allowed: true,
      supportsTools: true,
      price: { input: 1, output: 5 },
    });
    expect(await lookupModel("mock/gamma")).toMatchObject({ allowed: false, supportsTools: true });
    expect(await lookupModel("mock/no-tools")).toMatchObject({ allowed: false, supportsTools: false });
    expect(await lookupModel("mock/missing")).toBe("unknown");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("lookupModel with OpenRouter", () => {
  const live = () => Object.assign(settings, { mockLlm: false, allowedModels: ["acme/tools", "acme/retired"] });

  it("reads tool support and the price from the public list, without sending a key", async () => {
    live();
    const fetch = respond(LIST);
    vi.stubGlobal("fetch", fetch);
    const { lookupModel } = await catalogue();

    expect(await lookupModel("acme/tools")).toEqual({
      id: "acme/tools",
      allowed: true,
      supportsTools: true,
      price: { input: 1, output: 5 },
    });
    expect(await lookupModel("acme/plain")).toMatchObject({ allowed: false, supportsTools: false });
    expect(await lookupModel("acme/router")).toMatchObject({ supportsTools: true, price: null });
    expect(await lookupModel("acme/none")).toBe("unknown");

    // One request for the four lookups, with no headers at all.
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/models");
    expect(init.headers).toBeUndefined();
  });

  it("still lets an allowed model be tested when it is not listed, with an unknown price", async () => {
    live();
    vi.stubGlobal("fetch", respond(LIST));
    const { lookupModel } = await catalogue();
    expect(await lookupModel("acme/retired")).toEqual({
      id: "acme/retired",
      allowed: true,
      supportsTools: true,
      price: null,
    });
  });

  it.each([
    ["the request fails", vi.fn(async () => Promise.reject(new TypeError("fetch failed")))],
    ["OpenRouter answers with an error", respond({}, false)],
    ["the list has an unexpected shape", respond({ models: [] })],
  ])("cannot check an unlisted id when %s, but allowed models still work", async (_why, fetch) => {
    live();
    vi.stubGlobal("fetch", fetch);
    const { lookupModel } = await catalogue();
    expect(await lookupModel("acme/plain")).toBe("unavailable");
    expect(await lookupModel("acme/tools")).toMatchObject({ allowed: true, supportsTools: true, price: null });
  });
});
