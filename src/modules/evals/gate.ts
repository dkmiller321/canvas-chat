import { moduleGate } from "@/modules/switch";

/** The Evals off switch (PRD MOD6). The /evals layout and every /api/evals handler go through it. */
export const evals = moduleGate("evals");
