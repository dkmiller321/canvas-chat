import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { Module } from "@/modules/types";
import { CHAT_INSTRUCTIONS } from "./llm/instructions";
import { createMockModel } from "./llm/mock";
import { chatTools } from "./tools";

/**
 * Chat: conversations, messages, the document and code canvases, quick actions and
 * document export. Its sidebar entries are New chat and the conversation list, so it
 * has a sidebar section and no page link. It cannot be switched off.
 */
export const chatModule: Module = {
  id: "chat",
  name: "Chat",
  alwaysOn: true,
  routes: [
    "/page.tsx",
    "/c",
    "/api/chat",
    "/api/conversations",
    "/api/artifacts/[id]/export",
    "/api/artifacts/[id]/rewrite",
  ],
  // Diagrams embedded in documents, their export, and the diagram canvas beside the chat.
  uses: ["diagrams"],
  sidebar: async () => (await import("./components/conversation-list")).ConversationList,
  chat: {
    tools: chatTools,
    artifactKinds: ["document", "code"],
    instructions: CHAT_INSTRUCTIONS,
    open: (artifact) =>
      artifact.kind === "code"
        ? { language: artifact.language ?? "text", content: artifact.content }
        : { content: artifact.content },
  },
  mockModel: createMockModel,
  // Every artifact belongs to a conversation, so this empties the canvases too.
  reset: async () => {
    await db.execute(
      sql`truncate table artifact_versions, artifacts, messages, conversations restart identity cascade`,
    );
  },
};
