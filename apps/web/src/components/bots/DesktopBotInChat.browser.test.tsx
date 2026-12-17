import "~/index.css";
import {
  DEFAULT_CLIENT_SETTINGS,
  EnvironmentId,
  ProjectId,
  ThreadId,
  RunId,
} from "@lynxus-pro/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { AppSidebarLayout } from "../AppSidebarLayout";
import { SidebarInset } from "../ui/sidebar";
import { ChatRouteLayout } from "../ChatRouteLayout";
import { makeThreadFixture } from "../../test-fixtures";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironmentIdentities,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../../state/environments";
import { useThreadRouteTarget } from "../../hooks/useThreadRouteTarget";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { ChatHeader } from "../chat/ChatHeader";

vi.mock("~/env", async (original) => ({
  ...(await original<typeof import("~/env")>()),
  isElectron: true,
}));
vi.mock("~/state/entities", { spy: true });
vi.mock("~/state/environments", { spy: true });
vi.mock("~/hooks/useHandleNewThread", { spy: true });
vi.mock("~/hooks/useThreadRouteTarget", { spy: true });

vi.mock("./useSlackDotWorkspace", () => ({
  useSlackDotWorkspace: (environmentId: EnvironmentId) => ({
    current: "desktop-preview-thread",
    result: {
      authorization: undefined,
      status: ["paired-a", "paired-b"].includes(environmentId) ? "ready" : "unconfigured",
      latestReplyAt: 2,
      draftScope: "fixture:" + environmentId,
      threads: [],
      messages: [
        { id: "s1", role: "user", status: "accepted", text: "小D，帮我核对桌面侧栏。", at: 1 },
        {
          id: "s2",
          role: "bot",
          status: "reply",
          text: `已打开 ${environmentId} 上的小D会话。`,
          at: 2,
        },
      ],
    },
    initialLoading: false,
    draft: "",
    canSend: false,
    busy: false,
    status: "ready",
    action: { send: async () => {}, choose: () => {}, setDraft: () => {} },
  }),
}));
vi.mock("../ThreadRouteView", () => ({
  ThreadRouteView: ({
    target,
  }: {
    target: { threadRef: { environmentId: EnvironmentId; threadId: ThreadId } };
  }) => (
    <SidebarInset className="h-dvh">
      <ChatHeader
        activeThreadEnvironmentId={target.threadRef.environmentId}
        activeThreadId={target.threadRef.threadId}
        activeThreadTitle="工作区连接核对"
        isServerThread
        activeProject={null}
        parentThreadLink={null}
        onOpenThread={() => {}}
        rightPanelOpen={false}
        onNewThreadInProject={() => {}}
      />
      <p className="mx-auto mt-8 text-sm text-muted-foreground">普通会话的消息内容</p>
    </SidebarInset>
  ),
}));

it("groups paired Bot environments above Working, hides unconfigured environments and keeps the source route", async () => {
  await page.viewport(1120, 724);
  const local = EnvironmentId.make("local");
  const a = EnvironmentId.make("paired-a");
  const b = EnvironmentId.make("paired-b");
  const unavailable = EnvironmentId.make("unconfigured");
  const projectId = ProjectId.make("workspace");
  const initialSettings = getClientSettings();
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    boringSidebarEnabled: false,
    sidebarWorkingShelfEnabled: true,
    environmentIdentificationMode: "none",
  });
  const route = { environmentId: local, threadId: ThreadId.make("workspace-check") };
  const thread = makeThreadFixture({
    environmentId: local,
    projectId,
    id: route.threadId,
    title: "工作区连接核对",
  });
  const active = {
    ...thread,
    runtime: {
      ...thread.runtime,
      status: "running",
      activeRunId: RunId.make("test-run"),
      providerInstanceId: thread.providerInstanceId,
      lastError: null,
    } as NonNullable<typeof thread.runtime>,
  };
  const others = ["审查桌面布局", "整理项目文档", "检查打包流程"].map((title, i) =>
    makeThreadFixture({ environmentId: local, projectId, id: ThreadId.make("normal-" + i), title }),
  );
  vi.mocked(useProjects).mockReturnValue([
    {
      id: projectId,
      environmentId: local,
      title: "Workspace",
      workspaceRoot: "/preview/workspace",
      repositoryIdentity: null,
      defaultModelSelection: null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      scripts: [],
    },
  ]);
  vi.mocked(useQuietThreadShells).mockReturnValue([active, ...others]);
  vi.mocked(useConnectedEnvironmentIds).mockReturnValue([local, a, b, unavailable]);
  vi.mocked(useEnvironmentIdentities).mockReturnValue([
    { environmentId: local, label: "This Mac" },
    { environmentId: a, label: "工作电脑" },
    { environmentId: b, label: "家用电脑" },
    { environmentId: unavailable, label: "未授权环境" },
  ]);
  vi.mocked(useEnvironmentMachines).mockReturnValue(new Map([[local, "laptop"]]));
  vi.mocked(usePrimaryEnvironmentId).mockReturnValue(local);
  vi.mocked(useThreadRouteTarget).mockReturnValue({ kind: "server", threadRef: route });
  vi.mocked(useHandleNewThread).mockReturnValue({
    activeDraftThread: null,
    activeThread: null,
    defaultProjectRef: { environmentId: local, projectId },
    defaultProjectFallbackReady: true,
    handleNewThread: vi.fn().mockResolvedValue(null),
    routeDraftId: null,
    routeThreadRef: route,
  });
  try {
    await using screen = await render(
      <AppSidebarLayout>
        <ChatRouteLayout />
      </AppSidebarLayout>,
      { router: "/local/workspace-check" },
    );
    const sidebar = screen.getByRole("navigation", { name: "Threads" });
    const pin = sidebar.getByRole("button", { name: /小D.*家用电脑/ });
    const otherPin = sidebar.getByRole("button", { name: /小D.*工作电脑/ });
    await expect.element(sidebar.getByRole("heading", { name: "Bots" })).toBeVisible();
    expect(sidebar.getByRole("button", { name: /小D.*未授权环境/ }).elements()).toHaveLength(0);
    expect(sidebar.getByRole("button", { name: /小D.*This Mac/ }).elements()).toHaveLength(0);
    await expect.element(otherPin).toBeVisible();
    const working = sidebar.getByRole("button", { name: /^Working/ });
    await expect.element(pin).toBeVisible();
    expect(pin.element().querySelector("[data-bot-host-icon]")).not.toBeNull();
    await vi.waitFor(() => expect(pin.element().querySelector("[data-bot-unread]")).not.toBeNull());
    await expect.element(working).toBeVisible();
    expect(pin.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      working.element().getBoundingClientRect().top,
    );
    expect(
      sidebar.getByRole("combobox", { name: "Search threads" }).element().getBoundingClientRect()
        .bottom,
    ).toBeLessThan(pin.element().getBoundingClientRect().top);
    const originalSidebar = sidebar.element();
    await pin.click();
    await expect.element(pin).toHaveAttribute("aria-pressed", "true");
    expect(pin.element().querySelector("[data-bot-unread]")).toBeNull();
    await expect.element(screen.getByText("已打开 paired-b 上的小D会话。")).toBeVisible();
    expect(screen.router!.state.location.pathname).toBe("/local/workspace-check");
    expect(sidebar.element()).toBe(originalSidebar);
    const header = document.querySelector<HTMLElement>("[data-bot-header]")!;
    const title = header.querySelector<HTMLElement>("[data-bot-centered-title]")!;
    const mascot = title.querySelector<HTMLElement>("[data-dot-mascot]")!;
    const label = title.querySelector("h1")!;
    expect(title.textContent).toBe("小D");
    expect(getComputedStyle(header).borderBottomWidth).toBe("0px");
    expect(mascot.getBoundingClientRect().width).toBe(36);
    expect(pin.element().querySelector("[data-dot-mascot]")!.getBoundingClientRect().width).toBe(
      28,
    );
    expect(getComputedStyle(label).fontSize).toBe("10px");
    expect(label.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      mascot.getBoundingClientRect().bottom,
    );
    expect(document.querySelector("[data-bot-message-author] [data-dot-mascot]")).toBeNull();
    await expect.element(working).toBeVisible();
    await document.fonts.ready;
    await page.screenshot({ path: "bot-review/02-original-desktop-workspace.png" });
    await otherPin.click();
    await expect.element(screen.getByText("已打开 paired-a 上的小D会话。")).toBeVisible();
    await expect.element(otherPin).toHaveAttribute("aria-pressed", "true");
    screen.router!.history.back();
    await expect.element(screen.getByText("已打开 paired-b 上的小D会话。")).toBeVisible();
    screen.router!.history.back();
    await expect.element(screen.getByText("普通会话的消息内容")).toBeVisible();
    expect(sidebar.element()).toBe(originalSidebar);
  } finally {
    __setClientSettingsForTests(initialSettings);
  }
});
