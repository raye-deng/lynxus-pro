import { useGT, useMessages } from "gt-react-native";
import { Pressable } from "react-native";
import { pickableProjectGroups } from "@lynxus-pro/client-runtime/state/project-grouping";

import { SymbolView } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import { useProjects } from "../../state/entities";
import { useWorkspaceState } from "../../state/workspace";
import { workspaceListFilterIcon } from "../layout/workspace/WorkspaceListHeader.types";
import { buildHomeListFilterMenuItems, homeListFilterEnvironments } from "./home-list-filter-menu";
import { useHomeListOptions } from "./home-list-options";
import { buildHomeProjectScopes, resolveHomeProjectFilterScopes } from "./homeThreadList";

export function SessionListFilterButton() {
  const gt = useGT();
  const m = useMessages();
  const projects = useProjects();
  const { environments: workspaceEnvironments } = useWorkspaceState();
  const environments = homeListFilterEnvironments(workspaceEnvironments);
  const { options, setSelectedEnvironmentId, setSelectedProjectKeys } = useHomeListOptions(
    new Set(environments.map((environment) => environment.environmentId)),
  );
  const scopes = buildHomeProjectScopes(
    { projects, environmentId: null, projectGroupingMode: options.projectGroupingMode },
    m,
  );
  const selectedProjectKeys =
    resolveHomeProjectFilterScopes(scopes, projects, options)?.map((scope) => scope.key) ?? [];
  const customized = options.selectedEnvironmentId !== null || selectedProjectKeys.length > 0;
  const items = buildHomeListFilterMenuItems(
    {
      environments,
      projects: pickableProjectGroups(scopes).map((scope) => ({
        key: scope.key,
        label: scope.title,
      })),
      selectedEnvironmentId: options.selectedEnvironmentId,
      selectedProjectKeys,
      onEnvironmentChange: setSelectedEnvironmentId,
      onProjectChange: setSelectedProjectKeys,
    },
    m,
  );
  return (
    <Menu
      title={gt("Filter threads")}
      actions={menuActionsFromAppBarItems(items)}
      onPressAction={({ nativeEvent }) => findAppBarMenuItem(items, nativeEvent.event)?.onPress()}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt("Filter threads")}
        accessibilityState={{ selected: customized }}
        style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
      >
        <SymbolView
          name={workspaceListFilterIcon(customized)}
          size={22}
          tintColorClassName={customized ? "accent-primary" : "accent-drawer-foreground"}
        />
      </Pressable>
    </Menu>
  );
}
