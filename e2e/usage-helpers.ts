import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

/** Dollar amounts are compared to within a tenth of a cent (docs/E2E_TESTS.md §8). */
export const USD = 3;

export const MOCK_LABEL = "sk-or-v1-moc...key";

/** The mock account's script names (docs/E2E_TESTS.md §8.4). */
export type AccountScript =
  | "default"
  | "no-management-key"
  | "low-balance"
  | "negative-balance"
  | "key-limit"
  | "management-forbidden"
  | "key-rejected"
  | "rate-limited"
  | "unreachable"
  | "quiet";

export type ErrorCode = "key_rejected" | "no_permission" | "rate_limited" | "unreachable" | "provider_error";

/** One section of GET /api/usage (docs/E2E_TESTS.md §8.2). */
export type Section<T> =
  | { status: "ok"; readAt: string; data: T }
  | { status: "setup" }
  | { status: "error"; readAt: string; code: ErrorCode; message: string };

export type KeyData = {
  label: string;
  spend: { today: number; week: number; month: number; total: number };
  limit: { usd: number; remaining: number; reset: string | null } | null;
  freeRequests: { used: number; limit: number } | null;
  expiresAt: string | null;
};

export type BalanceData = {
  bought: number;
  used: number;
  remaining: number;
  level: "ok" | "low" | "empty";
  lowLine: number;
  runwayDays: number | null;
};

export type Sums = { usd: number; requests: number; promptTokens: number; completionTokens: number };

export type ActivityData = {
  from: string;
  to: string;
  days: { date: string; usd: number }[];
  models: ({ model: string } & Sums)[];
  total: Sums;
};

export type Usage = { key: Section<KeyData>; balance: Section<BalanceData>; activity: Section<ActivityData> };

export type Calls = { key: number; credits: number; activity: number };

export async function getUsage(request: APIRequestContext): Promise<Usage> {
  const res = await request.get("/api/usage");
  expect(res.status()).toBe(200);
  return (await res.json()) as Usage;
}

export async function refreshUsage(request: APIRequestContext): Promise<Usage> {
  const res = await request.post("/api/usage/refresh");
  expect(res.status()).toBe(200);
  return (await res.json()) as Usage;
}

/** Pick the mock account's script. It also empties the Usage cache. */
export async function pick(request: APIRequestContext, script: AccountScript) {
  const res = await request.post("/api/test/usage/account", { data: { script } });
  expect(res.status(), script).toBe(200);
}

export async function getCalls(request: APIRequestContext): Promise<Calls> {
  const res = await request.get("/api/test/usage/calls");
  expect(res.status()).toBe(200);
  return (await res.json()) as Calls;
}

/** The data of a section that must have been read. */
export function ok<T>(section: Section<T>): T {
  expect(section.status).toBe("ok");
  if (section.status !== "ok") throw new Error("The section was not read");
  return section.data;
}

/** A section that must have failed with this code. */
export function failed(section: Section<unknown>, code: ErrorCode) {
  expect(section).toMatchObject({ status: "error", code });
  if (section.status !== "error") throw new Error("The section did not fail");
  expect(section.message.trim()).not.toBe("");
  expect(Number.isNaN(Date.parse(section.readAt))).toBe(false);
  return section;
}

/** When a section was read. A section that was not read has no time. */
export function readAt(section: Section<unknown>): number {
  if (section.status === "setup") throw new Error("The section was not read");
  return Date.parse(section.readAt);
}

/** The UTC date `n` days before today, as YYYY-MM-DD. Day 1 is yesterday. */
export function day(n: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - n)).toISOString().slice(0, 10);
}

/** A numeric data attribute. A missing attribute never matches. */
export async function expectNumAttr(locator: Locator, name: string, value: number) {
  await expect
    .poll(
      async () => {
        const raw = await locator.getAttribute(name);
        return raw === null || raw.trim() === "" ? Number.NaN : Number(raw);
      },
      { timeout: 10_000 },
    )
    .toBeCloseTo(value, USD);
}

export const dayBar = (page: Page, n: number) => page.locator(`[data-testid="usage-day"][data-date="${day(n)}"]`);

/** Click Refresh and wait until the read is over. */
export async function refresh(page: Page) {
  const button = page.getByTestId("usage-refresh");
  const done = page.waitForResponse((res) => res.url().endsWith("/api/usage/refresh"));
  await button.click();
  expect((await done).status()).toBe(200);
  await expect(button).toBeEnabled();
}
