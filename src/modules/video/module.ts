import { Clapperboard } from "lucide-react";
import type { Module } from "@/modules/types";
import { video } from "./gate";

/**
 * Video: an idea becomes a still, and an approved still becomes a short clip (PRD
 * Addendum D, Part 2). The hooks load their code when they run, so listing the module
 * loads none of it.
 */
export const videoModule: Module = {
  id: video.id,
  name: "Video",
  routes: ["/video", "/api/video", "/api/test/video"],
  page: { href: "/video", icon: Clapperboard },
  // A clip that was waiting when the server stopped is picked up again from its rows (V9).
  startup: async () => {
    const { videoApp } = await import("./app");
    videoApp().wake();
  },
  // Stop the worker first, so none of its results land after the tables are emptied.
  reset: async () => {
    const [{ stopWorker }, { clearClips }, { removeClipFiles }, { clearChoices }, { resetMockState }] =
      await Promise.all([
        import("./worker"),
        import("./store"),
        import("./media"),
        import("./app"),
        import("./mock/providers"),
      ]);
    await stopWorker();
    for (const id of await clearClips()) await removeClipFiles(id);
    await clearChoices();
    resetMockState();
  },
};
