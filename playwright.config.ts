import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

const externalBaseUrl = process.env.BASE_URL;
// The port of the dev server Playwright starts. Windows sometimes reserves 3000; set E2E_PORT then.
const port = process.env.E2E_PORT ?? "3000";
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${port}`;
const smoke = process.env.RUN_SMOKE === "1";
// E2E-68, E2E-91 and E2E-100 need a server with modules switched off, so they have a run of their own
// (docs/E2E_TESTS.md §7.1, §9.1).
const modulesOff = process.env.MODULES_OFF === "1";

/** Settings the mock suite pins, so a developer's `.env` cannot change the results (§7.1). */
const mockEnv = {
  MOCK_LLM: "1",
  CLIP_SECONDS: "5",
  CLIP_RESOLUTION: "720p",
  VIDEO_DAILY_CAP_USD: "5",
  MEDIA_DIR: ".e2e-media",
  LOW_BALANCE_USD: "2",
  UPKEEP_MAX_AGE_DAYS: "8",
  DISABLED_MODULES: modulesOff ? "evals,video,usage,workflow" : "",
};

export default defineConfig({
  testDir: "e2e",
  // The specs share one database.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  grep: modulesOff ? /@modules-off/ : undefined,
  // @smoke hits the real model and only runs when asked for.
  grepInvert: modulesOff ? undefined : smoke ? /@modules-off/ : /@smoke|@modules-off/,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL,
    headless: true,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `pnpm exec next dev -H 127.0.0.1 -p ${port}`,
        url: `${baseURL}/api/health`,
        // A server that is already running was not started with the switched-off modules.
        reuseExistingServer: !process.env.CI && !modulesOff,
        timeout: 180_000,
        // The switched-off run is a mock run even when RUN_SMOKE is set.
        env: { ...(smoke && !modulesOff ? { MOCK_LLM: "0" } : mockEnv), PORT: port },
      },
});
