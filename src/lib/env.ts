import { z } from "zod";

const MOCK_MODELS = ["mock/alpha", "mock/beta"];
/** Modules that DISABLED_MODULES may not name: only a module with its own page can be switched off (PRD MOD6). */
export const ALWAYS_ON_MODULES = ["chat", "diagrams"];

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** An unset variable and an empty one (`NAME=`) both mean the default. */
const orDefault = <T extends z.ZodType>(type: T) => z.preprocess((v) => (v === "" ? undefined : v), type);

const schema = z
  .object({
    DATABASE_URL: z.string().url(),
    OPENROUTER_API_KEY: z.string().optional().default(""),
    ALLOWED_MODELS: csv,
    DEFAULT_MODEL: z.string().optional().default(""),
    TASK_MODEL: z.string().optional().default(""),
    MOCK_LLM: z
      .enum(["0", "1", ""])
      .optional()
      .transform((v) => v === "1"),
    DISABLED_MODULES: csv,
    IMAGE_MODEL: z.string().optional().default(""),
    VIDEO_MODEL: z.string().optional().default(""),
    CLIP_SECONDS: orDefault(z.coerce.number().int().positive().default(5)),
    CLIP_RESOLUTION: orDefault(z.string().default("720p")),
    VIDEO_DAILY_CAP_USD: orDefault(z.coerce.number().nonnegative().default(5)),
    MEDIA_DIR: orDefault(z.string().default("./data/media")),
    OPENROUTER_MANAGER_KEY: z.string().optional().default(""),
    LOW_BALANCE_USD: orDefault(
      z.coerce
        .number({ error: "LOW_BALANCE_USD must be a number" })
        .nonnegative({ error: "LOW_BALANCE_USD must be 0 or more" })
        .default(2),
    ),
    GITHUB_TOKEN: z.string().optional().default(""),
    UPKEEP_MAX_AGE_DAYS: orDefault(
      z.coerce
        .number({ error: "UPKEEP_MAX_AGE_DAYS must be a number" })
        .nonnegative({ error: "UPKEEP_MAX_AGE_DAYS must be 0 or more" })
        .default(8),
    ),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().default(3000),
  })
  .transform((e) => {
    const allowedModels = e.ALLOWED_MODELS.length > 0 ? e.ALLOWED_MODELS : e.MOCK_LLM ? MOCK_MODELS : [];
    const defaultModel = e.DEFAULT_MODEL || allowedModels[0] || "";
    const taskModel = e.TASK_MODEL || defaultModel;
    return {
      databaseUrl: e.DATABASE_URL,
      openRouterApiKey: e.OPENROUTER_API_KEY,
      mockLlm: e.MOCK_LLM,
      allowedModels,
      defaultModel,
      taskModel,
      /** Module ids. An id that this version has no module for is ignored. */
      disabledModules: e.DISABLED_MODULES,
      /** The Video module (PRD Addendum D). Empty model ids mean "not set". */
      imageModel: e.IMAGE_MODEL.trim(),
      videoModel: e.VIDEO_MODEL.trim(),
      clipSeconds: e.CLIP_SECONDS,
      clipResolution: e.CLIP_RESOLUTION.trim(),
      videoDailyCapUsd: e.VIDEO_DAILY_CAP_USD,
      mediaDir: e.MEDIA_DIR,
      /** The Usage module (PRD Addendum E). An empty management key means "not set". */
      openRouterManagerKey: e.OPENROUTER_MANAGER_KEY.trim(),
      lowBalanceUsd: e.LOW_BALANCE_USD,
      /** The Workflow module (PRD Addendum F). An empty token means "not set": GitHub is then never called. */
      githubToken: e.GITHUB_TOKEN.trim(),
      upkeepMaxAgeDays: e.UPKEEP_MAX_AGE_DAYS,
      host: e.HOST,
      port: e.PORT,
    };
  })
  .superRefine((e, ctx) => {
    if (e.allowedModels.length === 0) {
      ctx.addIssue({ code: "custom", message: "ALLOWED_MODELS must list at least one model (or set MOCK_LLM=1)" });
    }
    for (const [name, value] of [
      ["DEFAULT_MODEL", e.defaultModel],
      ["TASK_MODEL", e.taskModel],
    ] as const) {
      if (!e.allowedModels.includes(value)) {
        ctx.addIssue({ code: "custom", message: `${name} (${value}) must be one of ALLOWED_MODELS` });
      }
    }
    for (const id of e.disabledModules) {
      if (ALWAYS_ON_MODULES.includes(id)) {
        ctx.addIssue({ code: "custom", message: `DISABLED_MODULES names ${id}, which cannot be switched off` });
      }
    }
    if (!e.mockLlm && !e.openRouterApiKey) {
      ctx.addIssue({ code: "custom", message: "OPENROUTER_API_KEY is required unless MOCK_LLM=1" });
    }
  });

export type Env = z.output<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${result.error.issues.map((i) => `- ${i.message}`).join("\n")}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** The validated environment, parsed once on first use. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
