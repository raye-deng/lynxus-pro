import { LYNXUS_PRO_BRAND_MARK_SOURCE } from "../../../components/brandAssets";
import type { ReactNode } from "react";
import { useGT } from "gt-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { useUniwindTheme } from "../../../lib/useUniwindTheme";
import { flattenThemeColor } from "../../../lib/mobileTheme";
import { useWorkspaceConnectionState } from "../../../state/workspace";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { useWorkspaceTabs } from "./WorkspaceTabsContext";
import { NAVIGATION_TAB_ICONS, useEnabledNavigationTabs } from "./navigation-tabs";
import { SessionListFilterButton } from "../../home/SessionListFilterButton";
import { WorkspaceSidebarChrome } from "./WorkspaceSidebarChrome";

export function ConnectedWorkspaceSidebar(props: { readonly children: ReactNode }) {
  const gt = useGT();
  const colors = useUniwindTheme();
  const selectTab = useSelectWorkspaceTab();
  const workspace = useWorkspaceTabs()!;
  const enabled = useEnabledNavigationTabs({ includeSharedSlot: true });
  const insets = useSafeAreaInsets();
  const connection = useWorkspaceConnectionState();
  const { startNewTask } = useAdaptiveWorkspaceLayout();
  return (
    <WorkspaceSidebarChrome
      headerAction={<SessionListFilterButton />}
      brandImage={LYNXUS_PRO_BRAND_MARK_SOURCE}
      newThreadLabel={gt("New thread")}
      newThreadIcon={
        <SymbolView name="plus" size={28} tintColorClassName="accent-primary-foreground" />
      }
      tabs={[
        ...(
          [
            ["threads", gt("Chats", { $context: "navigation tab, list of chat threads" })],
            ["pullRequests", gt("Pull requests")],
            ["issues", gt("Issues", { $context: "screen title, list of issues" })],
          ] as const
        )
          .filter(([tab]) => enabled.includes(tab))
          .map(([id, label]) => ({
            id,
            label,
            icon: (
              <SymbolView
                name={NAVIGATION_TAB_ICONS[id]}
                size={20}
                tintColorClassName="accent-drawer-foreground"
              />
            ),
          })),
      ]}
      footer={[
        {
          id: "usage",
          label: gt("Usage", { $context: "navigation tab, provider usage limits" }),
          icon: (
            <SymbolView
              name="chart.bar.xaxis"
              size={20}
              tintColorClassName="accent-drawer-foreground"
            />
          ),
        },
        {
          id: "settings",
          label: gt("Settings"),
          icon: (
            <SymbolView name="gearshape" size={20} tintColorClassName="accent-drawer-foreground" />
          ),
        },
      ]}
      selectedTab={workspace.settingsOpen ? "settings" : workspace.state.selectedTab}
      palette={{
        background: flattenThemeColor(colors["--color-drawer"], colors["--color-screen"]),
        foreground: colors["--color-drawer-foreground"],
        border: colors["--color-border"],
        accent: colors["--color-primary"],
        accentForeground: colors["--color-primary-foreground"],
      }}
      bottomInset={insets.bottom}
      topInset={insets.top}
      disabled={!connection.hasConnections}
      onNewThread={startNewTask}
      onSelect={(id) => {
        if (
          id === "threads" ||
          id === "pullRequests" ||
          id === "issues" ||
          id === "usage" ||
          id === "settings"
        )
          selectTab(id);
      }}
    >
      {props.children}
    </WorkspaceSidebarChrome>
  );
}
