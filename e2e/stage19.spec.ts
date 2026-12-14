import { expect, test } from "@playwright/test";
import { HELLO, resetDb, sendAndWait } from "./helpers";
import { getModules, moduleById, sorted } from "./module-helpers";

test.beforeEach(resetDb);

test("E2E-67 @stage19 the module list", async ({ page, request }) => {
  const modules = await getModules(request);
  expect(new Set(modules.map((m) => m.id)).size).toBe(modules.length);
  for (const m of modules) {
    expect(m.name.trim(), m.id).not.toBe("");
    expect(m.enabled, m.id).toBe(true);
  }
  expect(moduleById(modules, "chat")).toMatchObject({ page: null, switchable: false });
  expect(moduleById(modules, "evals")).toMatchObject({ page: "/evals", switchable: true });

  // Each tool and each artifact kind belongs to exactly one module.
  expect(sorted(modules.flatMap((m) => m.tools))).toEqual(
    sorted(["create_document", "create_code", "edit_document", "create_diagram", "update_diagram"]),
  );
  expect(sorted(modules.flatMap((m) => m.artifactKinds))).toEqual(["code", "diagram", "document"]);

  await page.goto("/");
  const withPage = modules.filter((m) => m.page !== null);
  const links = page.locator("[data-module-id]");
  await expect(links).toHaveCount(withPage.length);
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("data-module-id")))).toEqual(
    withPage.map((m) => m.id),
  );
  for (const m of withPage) {
    const path = m.page ?? "";
    await expect(page.locator(`a[data-module-id="${m.id}"]`)).toHaveAttribute("href", path);
    expect((await request.get(path)).status(), path).toBe(200);
  }

  const evals = page.getByTestId("evals-link");
  await expect(evals).toHaveAttribute("data-module-id", "evals");
  await evals.click();
  await expect(page).toHaveURL(/\/evals$/);
});

// Runs only with MODULES_OFF=1, against a server started with DISABLED_MODULES=evals,video (§7.1).
test("E2E-68 @stage19 @modules-off switched-off modules", async ({ page, request }) => {
  const modules = await getModules(request);
  expect(moduleById(modules, "chat").enabled).toBe(true);
  expect(moduleById(modules, "evals").enabled).toBe(false);
  // Video joins the list in stage 20.
  const video = modules.find((m) => m.id === "video");
  if (video) expect(video.enabled).toBe(false);

  await page.goto("/");
  await expect(page.getByTestId("new-chat")).toBeVisible();
  await expect(page.getByTestId("evals-link")).toHaveCount(0);
  await expect(page.getByTestId("video-link")).toHaveCount(0);

  for (const path of ["/evals", "/video", "/api/evals/suite", "/api/evals/runs", "/api/video/status"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }

  await sendAndWait(page, "say hello");
  await expect(page.getByTestId("message-assistant").last()).toContainText(HELLO);
});
