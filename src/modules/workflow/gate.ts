import { moduleGate } from "@/modules/switch";

/** The Workflow off switch (PRD MOD6). Every /api/workflow handler goes through it. */
export const workflow = moduleGate("workflow");
