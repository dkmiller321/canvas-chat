import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { clearLibrary } from "@/lib/library";
import { chatTools } from "@/lib/tools";
import type { Module } from "@/modules/types";

/**
 * Chat: conversations, messages, and the document, code and diagram canvases. Its
 * code is in src/lib and src/components. It has no page of its own (its sidebar
 * entries are New chat and the conversation list) and cannot be switched off.
 */
export const chatModule: Module = {
  id: "chat",
  name: "Chat",
  chat: { tools: chatTools, artifactKinds: ["document", "code", "diagram"] },
  // Every artifact belongs to a conversation, so this empties the canvases too.
  reset: async () => {
    await db.execute(
      sql`truncate table artifact_versions, artifacts, messages, conversations restart identity cascade`,
    );
    await clearLibrary();
  },
};
