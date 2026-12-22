import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const DB = "postgres://u:p@localhost:5433/db";

describe("parseEnv", () => {
  it("falls back to the mock models when MOCK_LLM=1", () => {
    const e = parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", ALLOWED_MODELS: "", DEFAULT_MODEL: "", TASK_MODEL: "" });
    expect(e.allowedModels).toEqual(["mock/alpha", "mock/beta"]);
    expect(e.defaultModel).toBe("mock/alpha");
    expect(e.taskModel).toBe("mock/alpha");
    expect(e.mockLlm).toBe(true);
  });

  it("requires an API key outside mock mode", () => {
    expect(() => parseEnv({ DATABASE_URL: DB, MOCK_LLM: "0", ALLOWED_MODELS: "a/b" })).toThrow(/OPENROUTER_API_KEY/);
  });

  it("rejects a default model that is not allowed", () => {
    expect(() =>
      parseEnv({ DATABASE_URL: DB, OPENROUTER_API_KEY: "k", ALLOWED_MODELS: "a/b,c/d", DEFAULT_MODEL: "x/y" }),
    ).toThrow(/DEFAULT_MODEL/);
  });

  it("parses a real configuration", () => {
    const e = parseEnv({
      DATABASE_URL: DB,
      OPENROUTER_API_KEY: "k",
      ALLOWED_MODELS: " a/b , c/d ",
      DEFAULT_MODEL: "c/d",
      TASK_MODEL: "a/b",
      PORT: "4000",
    });
    expect(e).toMatchObject({ allowedModels: ["a/b", "c/d"], defaultModel: "c/d", taskModel: "a/b", port: 4000 });
    expect(e.mockLlm).toBe(false);
  });

  it("requires DATABASE_URL", () => {
    expect(() => parseEnv({ MOCK_LLM: "1" })).toThrow(/Invalid environment/);
  });

  it("switches no module off by default", () => {
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1" }).disabledModules).toEqual([]);
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", DISABLED_MODULES: "" }).disabledModules).toEqual([]);
  });

  it("reads the modules to switch off, and keeps an id that no module has", () => {
    const e = parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", DISABLED_MODULES: " evals , video,not-a-module " });
    expect(e.disabledModules).toEqual(["evals", "video", "not-a-module"]);
  });

  it.each(["chat", "diagrams"])("refuses to switch %s off, and names it", (id) => {
    expect(() => parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", DISABLED_MODULES: `evals,${id}` })).toThrow(
      new RegExp(`DISABLED_MODULES names ${id}, which cannot be switched off`),
    );
  });

  it("gives the video settings their defaults, also when a variable is set to nothing", () => {
    const defaults = {
      imageModel: "",
      videoModel: "",
      clipSeconds: 5,
      clipResolution: "720p",
      videoDailyCapUsd: 5,
      mediaDir: "./data/media",
    };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1" })).toMatchObject(defaults);
    const empty = {
      IMAGE_MODEL: "",
      VIDEO_MODEL: "",
      CLIP_SECONDS: "",
      CLIP_RESOLUTION: "",
      VIDEO_DAILY_CAP_USD: "",
      MEDIA_DIR: "",
    };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", ...empty })).toMatchObject(defaults);
  });

  it("reads the video settings", () => {
    const e = parseEnv({
      DATABASE_URL: DB,
      MOCK_LLM: "1",
      IMAGE_MODEL: " some/image ",
      VIDEO_MODEL: "some/video",
      CLIP_SECONDS: "8",
      CLIP_RESOLUTION: "1080p",
      VIDEO_DAILY_CAP_USD: "2.5",
      MEDIA_DIR: "/media",
    });
    expect(e).toMatchObject({
      imageModel: "some/image",
      videoModel: "some/video",
      clipSeconds: 8,
      clipResolution: "1080p",
      videoDailyCapUsd: 2.5,
      mediaDir: "/media",
    });
  });

  it.each([
    ["CLIP_SECONDS", "0"],
    ["CLIP_SECONDS", "2.5"],
    ["VIDEO_DAILY_CAP_USD", "-1"],
    ["VIDEO_DAILY_CAP_USD", "lots"],
    ["LOW_BALANCE_USD", "-1"],
    ["LOW_BALANCE_USD", "some"],
    ["UPKEEP_MAX_AGE_DAYS", "-1"],
    ["UPKEEP_MAX_AGE_DAYS", "weekly"],
  ])("refuses %s=%s", (name, value) => {
    expect(() => parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", [name]: value })).toThrow(/Invalid environment/);
  });

  it("gives the usage settings their defaults, also when a variable is set to nothing", () => {
    const defaults = { openRouterManagerKey: "", lowBalanceUsd: 2 };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1" })).toMatchObject(defaults);
    const empty = { OPENROUTER_MANAGER_KEY: "", LOW_BALANCE_USD: "" };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", ...empty })).toMatchObject(defaults);
  });

  it("reads the usage settings, and takes a line of 0 as no low-balance warning", () => {
    const e = parseEnv({
      DATABASE_URL: DB,
      MOCK_LLM: "1",
      OPENROUTER_MANAGER_KEY: " sk-or-v1-manager ",
      LOW_BALANCE_USD: "7.5",
    });
    expect(e).toMatchObject({ openRouterManagerKey: "sk-or-v1-manager", lowBalanceUsd: 7.5 });
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", LOW_BALANCE_USD: "0" }).lowBalanceUsd).toBe(0);
  });

  it("names LOW_BALANCE_USD when it cannot be read", () => {
    for (const value of ["-1", "some"]) {
      expect(() => parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", LOW_BALANCE_USD: value })).toThrow(/LOW_BALANCE_USD/);
    }
  });

  it("gives the workflow settings their defaults, also when a variable is set to nothing", () => {
    const defaults = { githubToken: "", upkeepMaxAgeDays: 8 };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1" })).toMatchObject(defaults);
    const empty = { GITHUB_TOKEN: "", UPKEEP_MAX_AGE_DAYS: "" };
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", ...empty })).toMatchObject(defaults);
  });

  it("reads the workflow settings, and takes 0 days as an upkeep run that must be from today", () => {
    const e = parseEnv({
      DATABASE_URL: DB,
      MOCK_LLM: "1",
      GITHUB_TOKEN: " github_pat_example ",
      UPKEEP_MAX_AGE_DAYS: "1.5",
    });
    expect(e).toMatchObject({ githubToken: "github_pat_example", upkeepMaxAgeDays: 1.5 });
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", UPKEEP_MAX_AGE_DAYS: "0" }).upkeepMaxAgeDays).toBe(0);
  });

  it("names UPKEEP_MAX_AGE_DAYS when it cannot be read", () => {
    for (const value of ["-1", "weekly"]) {
      expect(() => parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", UPKEEP_MAX_AGE_DAYS: value })).toThrow(
        /UPKEEP_MAX_AGE_DAYS/,
      );
    }
  });

  it("lets workflow be switched off", () => {
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", DISABLED_MODULES: "workflow" }).disabledModules).toEqual([
      "workflow",
    ]);
  });

  it("lets usage be switched off", () => {
    expect(parseEnv({ DATABASE_URL: DB, MOCK_LLM: "1", DISABLED_MODULES: "usage" }).disabledModules).toEqual(["usage"]);
  });
});
