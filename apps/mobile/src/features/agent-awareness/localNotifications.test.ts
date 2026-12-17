import { beforeEach, expect, it, vi } from "vite-plus/test";

const native = vi.hoisted(() => ({
  permission: vi.fn(),
  channel: vi.fn(),
  schedule: vi.fn(),
  subscribe: vi.fn(),
}));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: native.permission,
  setNotificationChannelAsync: native.channel,
  scheduleNotificationAsync: native.schedule,
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationVisibility: { PRIVATE: 2 },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("gt-react-native", () => ({ msg: (message: string) => message }));
vi.mock("../../i18n/messages", () => ({ m: (message: string) => message }));
vi.mock("../../state/atom-registry", () => ({ appAtomRegistry: { subscribe: native.subscribe } }));
vi.mock("../../state/threads", () => ({ environmentThreadShells: { threadShellsAtom: "shells" } }));

import { installLocalAgentNotifications, postLocalAgentAlerts } from "./localNotifications";

beforeEach(() => {
  vi.resetAllMocks();
  native.permission.mockResolvedValue({ granted: true });
});

it("shows the correct session title on a newly completed run and preserves its navigation", async () => {
  installLocalAgentNotifications();
  const update = native.subscribe.mock.calls[0]![1];
  const thread = {
    id: "thread-a",
    environmentId: "host-a",
    title: "Android 构建验证",
    archivedAt: null,
    deletedAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    latestRun: { runId: "run-a", status: "running", completedAt: null },
  };
  update([thread]);
  expect(native.schedule).not.toHaveBeenCalled();
  update([
    {
      ...thread,
      latestRun: {
        ...thread.latestRun,
        status: "completed",
        completedAt: new Date().toISOString(),
      },
    },
  ]);
  await vi.waitFor(() => expect(native.schedule).toHaveBeenCalledOnce());
  expect(native.channel).toHaveBeenCalledWith(
    "agent-alerts",
    expect.objectContaining({ lockscreenVisibility: 2 }),
  );
  expect(native.schedule).toHaveBeenCalledWith({
    content: {
      title: "Agent task complete",
      body: "Android 构建验证",
      data: { environmentId: "host-a", threadId: "thread-a" },
    },
    trigger: { channelId: "agent-alerts" },
  });
});

it("leaves unnamed notifications generic and does not bypass denied permission", async () => {
  await postLocalAgentAlerts([{ title: "New Bot reply", data: {} }]);
  expect(native.schedule.mock.calls[0]?.[0].content.body).toBe(
    "Open Lynxus Pro to view the session.",
  );
  native.schedule.mockClear();
  native.permission.mockResolvedValue({ granted: false });
  await postLocalAgentAlerts([{ title: "Completed", sessionTitle: "Private session", data: {} }]);
  expect(native.schedule).not.toHaveBeenCalled();
});
