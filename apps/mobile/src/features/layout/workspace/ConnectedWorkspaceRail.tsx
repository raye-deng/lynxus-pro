import { androidSessionStatus } from "./android-session-status";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { workspaceRailColors } from "./android-workspace-navigation-colors";
import { useGT } from "gt-react-native";
import { useNavigationState } from "@react-navigation/native";
import { selectedWorkspaceThreadKey } from "./selected-workspace-thread";
import { useSidebarResizePreview } from "../sidebar-resize-preview";
import { useAtomValue } from "@effect/atom-react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMemo, useState } from "react";
import { Keyboard, useWindowDimensions } from "react-native";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { useWorkspaceConnectionState } from "../../../state/workspace";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { resizedSidebarWidth, SIDEBAR_RAIL_WIDTH, SIDEBAR_SNAP_WIDTH } from "../sidebar-width";
import { useProjects } from "../../../state/entities";
import { threadListEnvironmentsAtom } from "../../../state/presentation";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../../state/olderSettledShelf";
import { steadyNavigationThreadShellsAtom } from "../../../state/threads";
import { scopedProjectKey, scopedThreadKey } from "../../../lib/scopedEntities";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { resolveThreadListV2RowStatus } from "../../threads/threadListV2";
import { projectInitials } from "./project-initials";
import { projectAutoMonogram, resolveProjectIconGlyph } from "../../../lib/projectIcon";
import { useAndroidWorkspaceRoot } from "./AndroidWorkspaceTabsProvider";
import { useSelectWorkspaceDetail } from "./useSelectWorkspaceDetail";
import { WorkspaceContextRail } from "./WorkspaceContextRail";
import { orderCompactSessions } from "./compact-session-rail";
import { useWorkspaceTabs } from "./WorkspaceTabsContext";
import { workspaceUsesColumns } from "./workspace-tabs-state";

export function ConnectedWorkspaceRail(props: { readonly selectedId?: string | null }) {
  const gt = useGT();
  const { themeVariables, themeAppearance } = useAppearancePreferences();
  const railColors = workspaceRailColors(themeVariables);
  const selectedThread = useNavigationState(selectedWorkspaceThreadKey);
  const projects = useProjects();
  const threads = useAtomValue(steadyNavigationThreadShellsAtom);
  const { settlementEnvironmentIds } = useAtomValue(threadListEnvironmentsAtom);
  const [settledLimit, setSettledLimit] = useState(24);
  const scopes = useMemo(
    () =>
      [...settlementEnvironmentIds].map((environmentId) => ({ environmentId, projectIds: null })),
    [settlementEnvironmentIds],
  );
  const olderSettled = useOlderSettledShelf({ scopes, expanded: true, visibleCount: settledLimit });
  const listedSettled = threads.filter(
    (thread) => thread.settledAt && olderSettled.isListed(thread),
  );
  useOlderSettledShelfGrowth(olderSettled, listedSettled);
  const showMore = olderSettled.unloadedCount(threads) > 0;
  const workspace = useWorkspaceTabs();
  const selectDetail = useSelectWorkspaceDetail();
  const { revealPrimarySidebar, setPrimarySidebarWidth, startNewTask } =
    useAdaptiveWorkspaceLayout();
  const selectTab = useSelectWorkspaceTab();
  const connection = useWorkspaceConnectionState();
  const { width } = useWindowDimensions();
  const sidebarDrag = useSidebarResizePreview();
  const statusLabels = useMemo(
    () => ({
      working: gt("In progress"),
      waiting: gt("Needs attention"),
      failed: gt("Failed", { $context: "thread status" }),
      idle: gt("Idle", { $context: "thread status" }),
      settled: gt("Settled"),
    }),
    [gt],
  );
  const androidRoot = useAndroidWorkspaceRoot();
  const expand = () => {
    Keyboard.dismiss();
    if (
      androidRoot?.settingsOpen ||
      workspace?.settingsOpen ||
      (workspace && !workspaceUsesColumns(workspace.state.selectedTab))
    )
      selectTab("threads");
    revealPrimarySidebar();
  };
  const insets = useSafeAreaInsets();
  const { items, byId } = useMemo(() => {
    const projectsById = new Map(
      projects.map((project) => [
        scopedProjectKey(project.environmentId, project.id),
        project,
      ]),
    );
    const byId = new Map(
      threads.map((thread) => [scopedThreadKey(thread.environmentId, thread.id), thread]),
    );
    const items = orderCompactSessions(
      [...byId].map(([id, thread]) => {
        const rowStatus = resolveThreadListV2RowStatus(thread);
        const status = androidSessionStatus(rowStatus, Boolean(thread.settledAt));
        const project = projectsById.get(scopedProjectKey(thread.environmentId, thread.projectId));
        const projectTitle = project?.title ?? thread.title;
        const glyph = resolveProjectIconGlyph(project?.projectIcon, projectTitle) ??
          projectAutoMonogram(projectTitle);
        return {
          id,
          label: thread.title,
          kind: "session" as const,
          recency: thread.latestUserMessageAt,
          status,
          statusLabel: statusLabels[status],
          initials: glyph?.kind === "monogram" ? Array.from(glyph.text).slice(0, 2).join("") : projectInitials(projectTitle),
          tone: glyph?.kind === "monogram" ? glyph.color : "gray",
        };
      }),
    );
    return { items, byId };
  }, [projects, statusLabels, threads]);
  return (
    <WorkspaceContextRail
      colors={railColors}
      dark={themeAppearance === "dark"}
      items={items}
      selectedId={props.selectedId ?? selectedThread}
      expandLabel={gt("Show sidebar")}
      dismissPreviewLabel={gt("Dismiss title preview")}
      viewportWidth={width}
      onRequestOlder={
        showMore && !olderSettled.loading && !olderSettled.failed
          ? () => setSettledLimit((current) => Math.max(current, listedSettled.length) + 24)
          : undefined
      }
      retryOlder={olderSettled.failed ? olderSettled.retry : undefined}
      retryOlderLabel={gt("Retry loading older conversations")}
      topInset={insets.top}
      bottomInset={insets.bottom}
      footer={[
        {
          id: "usage",
          label: gt("Usage", { $context: "navigation tab, provider usage limits" }),
          icon: (
            <SymbolView name="chart.bar.xaxis" size={22} tintColor={railColors.unselectedColor} />
          ),
          onPress: () => selectTab("usage"),
        },
        {
          id: "create",
          label: gt("New thread"),
          icon: <SymbolView name="plus" size={28} tintColor={railColors.createForeground} />,
          onPress: startNewTask,
          disabled: !connection.hasConnections,
        },
        {
          id: "settings",
          label: gt("Settings"),
          icon: <SymbolView name="gearshape" size={22} tintColor={railColors.unselectedColor} />,
          onPress: () => selectTab("settings"),
        },
      ]}
      onExpand={expand}
      onDragStart={() => sidebarDrag?.begin(SIDEBAR_RAIL_WIDTH)}
      onDragMove={(translation) =>
        sidebarDrag?.move(Math.min(width - 320, SIDEBAR_RAIL_WIDTH + translation))
      }
      onDragEnd={() => sidebarDrag?.end()}
      onPullOpen={(translation) => {
        setPrimarySidebarWidth?.(
          resizedSidebarWidth(
            SIDEBAR_RAIL_WIDTH,
            Math.max(SIDEBAR_SNAP_WIDTH - SIDEBAR_RAIL_WIDTH, translation),
            width,
          ),
        );
        expand();
      }}
      onSelect={({ id }) => {
        const thread = byId.get(id);
        if (thread)
          selectDetail({
            name: "Thread",
            params: { environmentId: String(thread.environmentId), threadId: String(thread.id) },
          });
      }}
    />
  );
}
