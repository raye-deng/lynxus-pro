import { msg } from "gt-react-native";
import type { ViewStyle } from "react-native";
import { SIDEBAR_SESSION_ROW_STYLE, SIDEBAR_SESSION_CONTAINER_STYLE } from "./sidebar-row-style";

import { m, type MessageResolver } from "../../i18n/messages";
import type { MobileThemeVariables } from "../../lib/mobileTheme";

export const THREAD_LIST_V2_MONO_FONT = "Menlo";
export const THREAD_LIST_V2_ROW_CONTENT_CLASS_NAME = "px-5 py-2.5";
export const THREAD_LIST_V2_ROW_DIVIDERS = true;
export const THREAD_LIST_V2_SIDEBAR_ROW_STYLE = SIDEBAR_SESSION_ROW_STYLE;
export const THREAD_LIST_V2_SIDEBAR_ROW_CONTAINER_STYLE = SIDEBAR_SESSION_CONTAINER_STYLE;

export const selectedThreadRowColors = {
  foregroundClassName: "text-thread-selected-foreground",
  mutedForegroundClassName: "text-thread-selected-foreground-muted",
  iconTintClassName: "accent-thread-selected-foreground",
  mutedIconTintClassName: "accent-thread-selected-foreground-muted",
};

export function getThreadListV2NewBranchMenuTitle(_branch: string, resolve: MessageResolver = m) {
  return resolve(msg("New thread on branch"));
}

export function getThreadListV2RowAppearance(
  theme: MobileThemeVariables,
  sidebarPane: boolean,
  selected: boolean,
  androidCard = false,
) {
  const selectedBackgroundColor = theme["--color-thread-selected"];
  const androidSurface = selected ? selectedBackgroundColor : theme["--color-grouped-card"];
  const androidCardStyle: ViewStyle = {
    backgroundColor: androidSurface, borderRadius: 12, borderWidth: 1, overflow: "hidden",
    borderColor: selected ? theme["--color-primary"] : theme["--color-border-subtle"],
    minHeight: 52,
  };
  const style: ViewStyle | undefined = androidCard ? androidCardStyle : sidebarPane
    ? {
        backgroundColor: selected ? selectedBackgroundColor : theme["--color-drawer"],
        borderBottomColor: theme["--color-border"],
        borderRadius: THREAD_LIST_V2_SIDEBAR_ROW_STYLE.borderRadius,
      }
    : undefined;
  const swipeContainerStyle: ViewStyle | undefined = androidCard
    ? { marginHorizontal: 10, marginBottom: 6, borderRadius: 12, overflow: "hidden" }
    : sidebarPane
    ? THREAD_LIST_V2_SIDEBAR_ROW_CONTAINER_STYLE
    : undefined;

  return {
    className: androidCard || sidebarPane ? undefined : "bg-screen",
    interactionClassName: sidebarPane ? "bg-thread-hover" : "bg-row-hover",
    interactionOpacity: selected ? 0 : 1,
    foregroundClassName: sidebarPane ? "text-drawer-foreground" : "text-foreground",
    mutedForegroundClassName: sidebarPane
      ? "text-drawer-foreground-muted"
      : "text-foreground-muted",
    tertiaryForegroundClassName: sidebarPane
      ? "text-drawer-foreground-muted"
      : "text-foreground-tertiary",
    mutedIconTintClassName: sidebarPane
      ? "accent-drawer-foreground-muted"
      : "accent-foreground-muted",
    tertiaryIconTintClassName: sidebarPane
      ? "accent-drawer-foreground-muted"
      : "accent-foreground-tertiary",
    style,
    cardStyle: androidCard ? androidCardStyle : sidebarPane ? { ...style, ...THREAD_LIST_V2_SIDEBAR_ROW_STYLE } : undefined,
    swipeContainerStyle,
    swipeBackgroundColor: theme[sidebarPane ? "--color-drawer" : "--color-screen"],
    providerIconSurfaceColor: androidCard ? androidSurface : sidebarPane
      ? selected
        ? selectedBackgroundColor
        : theme["--color-drawer"]
      : theme["--color-screen"],
  };
}
