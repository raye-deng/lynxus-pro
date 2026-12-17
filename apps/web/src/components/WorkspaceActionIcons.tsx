import {
  WORKSPACE_ACTION_PATHS,
  WORKSPACE_ACTION_STROKE_WIDTH,
} from "@lynxus-pro/shared/workspaceActionIcons";
import { createLucideIcon } from "lucide-react";

function workspaceIcon(action: keyof typeof WORKSPACE_ACTION_PATHS) {
  return createLucideIcon(
    action,
    WORKSPACE_ACTION_PATHS[action].map((d) => [
      "path",
      { d, key: d, strokeWidth: String(WORKSPACE_ACTION_STROKE_WIDTH) },
    ]),
  );
}

export const NewThreadActionIcon = workspaceIcon("newThread");
export const SearchActionIcon = workspaceIcon("search");
export const SidebarActionIcon = workspaceIcon("sidebar");
export const SidebarCloseActionIcon = workspaceIcon("sidebarClose");
export const ReviewActionIcon = workspaceIcon("review");
export const TerminalActionIcon = workspaceIcon("terminal");
export const AttachActionIcon = workspaceIcon("attach");
export const SendActionIcon = workspaceIcon("send");
