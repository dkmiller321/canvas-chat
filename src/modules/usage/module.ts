import type { Module } from "@/modules/types";
import { usage } from "./gate";

/**
 * Usage: what OpenRouter reports about the owner's account and key (PRD Addendum E).
 * It has no tables and no startup work, and it uses no other module.
 */
export const usageModule: Module = {
  id: usage.id,
  name: "Usage",
  routes: ["/api/usage", "/api/test/usage"],
  // Nothing is stored: the reset drops the kept answers and returns the mock account to its default.
  reset: async () => {
    const [{ usageApp }, { resetMock }] = await Promise.all([import("./app"), import("./mock")]);
    usageApp().forget();
    resetMock();
  },
};
