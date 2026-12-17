import { useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { StandaloneStack } from "../nested-stacks";
import { pageRoute } from "../route-options";
import { getCompactBrandHeaderOptions } from "./brand-header-options";
import { ConnectedWorkspaceSidebar } from "./ConnectedWorkspaceSidebar";
import { useWorkspaceTabs } from "./WorkspaceTabsContext";
import { PullRequestsScreen } from "../../pull-requests/PullRequestsScreen";
import { IssuesScreen } from "../../issues/IssuesScreen";

/** The sidebar owns its chrome; the nested stack only hosts the selected list. */
export function WorkspaceSidebarColumn(props: {
  readonly width: number;
  readonly children: ReactNode;
}) {
  const m = useMessages();
  const workspace = useWorkspaceTabs();
  const options = {
    ...pageRoute(),
    ...getCompactBrandHeaderOptions({ fontSize: 18, fontWeight: "800" }, m),
    headerShown: false,
  };
  return (
    <View
      testID="thread-navigation-sidebar"
      className="flex-1 border-border bg-drawer"
      style={{ borderRightWidth: StyleSheet.hairlineWidth, width: props.width }}
    >
      <ConnectedWorkspaceSidebar>
        <StandaloneStack surface="sidebar" options={options}>
          {workspace?.state.selectedTab === "pullRequests" ? (
            <PullRequestsScreen sidebar />
          ) : workspace?.state.selectedTab === "issues" ? (
            <IssuesScreen sidebar />
          ) : (
            props.children
          )}
        </StandaloneStack>
      </ConnectedWorkspaceSidebar>
    </View>
  );
}
