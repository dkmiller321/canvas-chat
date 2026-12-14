"use client";

import { useChatState } from "./chat-state";
import { ChatView, type ChatViewProps } from "@/modules/chat/components/chat/chat-view";

/** A fresh chat; remounts on every "New chat" click even when the URL is already "/". */
export function NewChat(props: Omit<ChatViewProps, "conversationId" | "initialMessages" | "initialArtifacts">) {
  const { newChatKey } = useChatState();
  return <ChatView key={newChatKey} conversationId={null} initialMessages={[]} initialArtifacts={[]} {...props} />;
}
