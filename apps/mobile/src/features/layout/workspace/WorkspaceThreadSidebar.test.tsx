import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

const harness = vi.hoisted(() => ({
  selected: null as string | null,
  props: {} as Record<string, unknown>,
}));
vi.mock("../../../lib/uuid", () => ({ uuidv4: () => "draft-id" }));
vi.mock("@react-navigation/native", () => ({
  useNavigation: () => ({}),
  useNavigationState: () => harness.selected,
}));
vi.mock("../adaptive-workspace-context", () => ({
  useAdaptiveWorkspaceLayout: () => ({ layout: { listPaneWidth: 320 } }),
  useWorkspacePaneState: () => ({
    panes: { primarySidebarVisible: true },
    primarySidebarSearchQuery: "",
  }),
}));
vi.mock("../../home/usePendingTaskListActions", () => ({ usePendingTaskListActions: () => ({}) }));
vi.mock("../../settings/settings-navigation", () => ({ openSettings: vi.fn() }));
vi.mock("../../threads/use-open-thread-pull-requests", () => ({
  useOpenThreadPullRequests: () => vi.fn(),
}));
vi.mock("./useSelectWorkspaceDetail", () => ({ useSelectWorkspaceDetail: () => vi.fn() }));
vi.mock("../../threads/ThreadNavigationSidebar", () => ({
  ThreadNavigationSidebar: (props: Record<string, unknown>) => {
    harness.props = props;
    return null;
  },
}));
import { WorkspaceThreadSidebar } from "./WorkspaceThreadSidebar";

it("updates the highlighted session without injecting a project filter", async () => {
  const root = createRoot(document.createElement("div"));
  for (const selected of [null, "env:project-a-thread", "env:project-b-thread"]) {
    harness.selected = selected;
    await act(async () => root.render(<WorkspaceThreadSidebar />));
    expect(harness.props.selectedThreadKey).toBe(selected);
    expect(harness.props.projectFilterKey).toBeUndefined();
  }
  act(() => root.unmount());
});
