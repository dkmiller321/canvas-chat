import { expect, type APIRequestContext } from "@playwright/test";

/** One entry of GET /api/modules (docs/E2E_TESTS.md §7.2). */
export type ModuleInfo = {
  id: string;
  name: string;
  page: string | null;
  switchable: boolean;
  enabled: boolean;
  tools: string[];
  artifactKinds: string[];
};

export async function getModules(request: APIRequestContext): Promise<ModuleInfo[]> {
  const res = await request.get("/api/modules");
  expect(res.status()).toBe(200);
  return (await res.json()) as ModuleInfo[];
}

export function moduleById(modules: ModuleInfo[], id: string): ModuleInfo {
  const found = modules.find((m) => m.id === id);
  if (!found) throw new Error(`No module ${id} in /api/modules`);
  return found;
}

export const sorted = (values: string[]) => [...values].sort();
