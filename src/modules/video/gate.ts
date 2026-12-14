import { moduleGate } from "@/modules/switch";

/** The Video off switch (PRD MOD6). The /video layout and every /api/video handler go through it. */
export const video = moduleGate("video");
