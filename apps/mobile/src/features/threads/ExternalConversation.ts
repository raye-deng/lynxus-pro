import { createContext, type ReactNode } from "react";
import type { ThreadFeedMessage } from "../../lib/threadActivity";

/** Presentation for messages originating outside an orchestration session. */
export const ExternalConversation = createContext<{
  author: ReactNode;
  renderAttachments: (message: ThreadFeedMessage) => ReactNode;
  reply: (message: ThreadFeedMessage) => void;
  canReply: boolean;
} | null>(null);
