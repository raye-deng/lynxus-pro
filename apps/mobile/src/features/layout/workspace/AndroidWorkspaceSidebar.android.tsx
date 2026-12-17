import { LYNXUS_PRO_BRAND_MARK_SOURCE } from "../../../components/brandAssets";
import { WorkspaceNoTabs } from "./WorkspaceNoTabs";
import { NAVIGATION_TAB_ICONS, useEnabledNavigationTabs } from "./navigation-tabs";
import { NAVIGATION_TAB_ORDER } from "./navigation-tab-order";
import { useNavigationState } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View } from "react-native";
import { useGT } from "gt-react-native";
import { SessionListFilterButton } from "../../home/SessionListFilterButton";
import { WorkspaceSidebarChrome } from "./WorkspaceSidebarChrome";
import { useUniwindTheme } from "../../../lib/useUniwindTheme";
import { flattenThemeColor } from "../../../lib/mobileTheme";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { useWorkspaceConnectionState } from "../../../state/workspace";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { ScreenContent } from "../../../components/ui/ScreenContent";
import { PullRequestsScreen } from "../../pull-requests/PullRequestsScreen";
import { ListSearchToolbar } from "./ListSearchToolbar.android";
import { IssuesScreen } from "../../issues/IssuesScreen";
import { selectedIssueKey } from "../../issues/issueParams";
import { selectedPullRequestKey } from "../../pull-requests/pullRequestSelection";
import { AndroidHomeFabLayout } from "../../home/AndroidHomeFab";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { WorkspaceTabsContext, useWorkspaceTabs } from "./WorkspaceTabsContext";
import { WorkspaceTabPanes } from "./WorkspaceTabPanes";
import { WorkspaceThreadSidebar } from "./WorkspaceThreadSidebar";

/** The Home route in the sidebar column: the selected tab's list. */
export function AndroidWorkspaceSidebar() {
  const gt = useGT();
  const colors = useUniwindTheme();
  const selectTab = useSelectWorkspaceTab();
  const connectionState = useWorkspaceConnectionState();
  const workspace = useWorkspaceTabs()!;
  const enabled = useEnabledNavigationTabs({ includeSharedSlot: true });
  const insets = useSafeAreaInsets();
  const { revealPrimarySidebar, startNewTask } = useAdaptiveWorkspaceLayout();
  const selectedPullRequest = useNavigationState(selectedPullRequestKey);
  const selectedIssue = useNavigationState(selectedIssueKey);
  const context = { ...workspace, bottomClearance: 16 };
  if (enabled.length === 0) return <WorkspaceNoTabs />;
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
      selectedTab={workspace.state.selectedTab}
      palette={{
        background: flattenThemeColor(colors["--color-drawer"], colors["--color-screen"]),
        foreground: colors["--color-drawer-foreground"],
        border: colors["--color-border"],
        accent: colors["--color-primary"],
        accentForeground: colors["--color-primary-foreground"],
      }}
      bottomInset={insets.bottom}
      topInset={insets.top}
      disabled={!connectionState.hasConnections}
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
      <View className="flex-1">
        <WorkspaceTabPanes
          tabs={NAVIGATION_TAB_ORDER}
          selected={workspace.state.selectedTab}
          renderTab={(tab) =>
            tab === "threads" ? (
              <AndroidHomeFabLayout sidebar disabled onStartNewTask={startNewTask}>
                <WorkspaceThreadSidebar />
              </AndroidHomeFabLayout>
            ) : tab === "usage" || tab === "workflows" ? (
              <View className="flex-1 bg-screen" />
            ) : tab === "issues" ? (
              <WorkspaceTabsContext value={context}>
                <IssuesScreen
                  sidebar
                  selectedIssueKey={selectedIssue}
                  renderFrame={(filters, list) => (
                    <View className="flex-1 bg-header">
                      <ListSearchToolbar
                        tab="issues"
                        filters={filters}
                        onRequestVisibility={revealPrimarySidebar}
                      />
                      <ScreenContent insetHorizontal>{list}</ScreenContent>
                    </View>
                  )}
                />
              </WorkspaceTabsContext>
            ) : (
              <WorkspaceTabsContext value={context}>
                <PullRequestsScreen
                  sidebar
                  selectedPullRequestKey={selectedPullRequest}
                  renderFrame={(filters, list) => (
                    <View className="flex-1 bg-header">
                      <ListSearchToolbar
                        tab="pullRequests"
                        filters={filters}
                        onRequestVisibility={revealPrimarySidebar}
                      />
                      <ScreenContent insetHorizontal>{list}</ScreenContent>
                    </View>
                  )}
                />
              </WorkspaceTabsContext>
            )
          }
        />
      </View>
    </WorkspaceSidebarChrome>
  );
}
