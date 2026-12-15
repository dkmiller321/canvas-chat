import { moduleGate } from "@/modules/switch";

/** The Usage off switch (PRD MOD6). Every /api/usage handler goes through it. */
export const usage = moduleGate("usage");
