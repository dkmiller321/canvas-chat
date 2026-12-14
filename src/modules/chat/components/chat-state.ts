"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

/**
 * What the conversation list in the sidebar and the chat page tell each other. They sit in
 * different parts of the shell, so the state is kept here, outside the component tree.
 */
type ChatState = {
  /** Changes on every "New chat" so the chat view remounts even when the URL is already "/". */
  newChatKey: string;
  /** Bumped whenever the conversation list may have changed (new chat, title, rename, delete). */
  conversationsVersion: number;
};

let state: ChatState = { newChatKey: "first", conversationsVersion: 0 };
const listeners = new Set<() => void>();

function update(next: ChatState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => state;

export function useChatState() {
  const router = useRouter();
  const pathname = usePathname();
  const { newChatKey, conversationsVersion } = useSyncExternalStore(subscribe, read, read);

  const startNewChat = useCallback(() => {
    update({ ...state, newChatKey: crypto.randomUUID() });
    if (pathname !== "/") router.push("/");
  }, [pathname, router]);

  const conversationsChanged = useCallback(
    () => update({ ...state, conversationsVersion: state.conversationsVersion + 1 }),
    [],
  );

  return { newChatKey, startNewChat, conversationsVersion, conversationsChanged };
}
