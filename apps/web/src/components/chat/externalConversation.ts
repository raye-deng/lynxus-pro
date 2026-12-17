import { createContext, type ReactNode } from "react";
import type { ChatMessage } from "../../types";

/** Use normal Session rows for text transports that don't have orchestration turns. */
export const ExternalConversation = createContext<{
  author: ReactNode;
  renderAttachments: (message: ChatMessage) => ReactNode;
  reply: (message: ChatMessage) => void;
  canReply: boolean;
} | null>(null);
