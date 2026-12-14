import { expect, test } from "@playwright/test";
import { createDiagram, getArtifact, resetDb } from "./helpers";
import { getModules, moduleById, sorted } from "./module-helpers";

test.beforeEach(resetDb);

// Stage 23 adds no behaviour: besides this scenario, every earlier spec must still pass unedited.
test("E2E-86 @stage23 the Diagrams module", async ({ page, request }) => {
  const modules = await getModules(request);
  expect(modules.map((m) => m.id)).toEqual(expect.arrayContaining(["chat", "diagrams", "evals", "video"]));

  const diagrams = moduleById(modules, "diagrams");
  expect(diagrams).toMatchObject({ page: null, switchable: false });
  expect(sorted(diagrams.tools)).toEqual(["create_diagram", "update_diagram"]);
  expect(diagrams.artifactKinds).toEqual(["diagram"]);

  const chat = moduleById(modules, "chat");
  expect(sorted(chat.tools)).toEqual(["create_code", "create_document", "edit_document"]);
  expect(sorted(chat.artifactKinds)).toEqual(["code", "document"]);

  await page.goto("/");
  await expect(page.locator('[data-module-id="diagrams"]')).toHaveCount(0);

  // Diagrams are still made in a chat.
  const id = await createDiagram(page, request, { goto: false });
  const diagram = await getArtifact(request, id);
  expect(diagram.title).toBe("Login Flow");
  expect(diagram.currentVersion?.versionNo).toBe(1);
});
