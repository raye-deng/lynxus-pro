import { afterEach, expect, it, vi } from "vite-plus/test";

const runtime = vi.hoisted(() => ({
  app: { currentState: "active", addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  platform: { OS: "android" },
  running: false,
  request: vi.fn(),
  post: vi.fn(),
  observe: vi.fn(),
  environment: { environmentId: "paired-mac", isEnabled: true, connectionState: "connected" },
}));
vi.mock("react-native", () => ({ AppState: runtime.app, Platform: runtime.platform }));
vi.mock("gt-react-native", () => ({ msg: (title: string) => title }));
vi.mock("../../i18n/messages", () => ({ m: (title: string) => title }));
vi.mock("../../state/atom-registry", () => ({
  appAtomRegistry: {
    get: () => [runtime.environment],
    subscribe: (_atom: unknown, callback: () => void) => {
      callback();
      return vi.fn();
    },
  },
}));
vi.mock("../../state/mcpApps", () => ({ mcpAppEnvironment: { slackDot: "read" } }));
vi.mock("../../state/workspace", () => ({ workspaceConnections: { environmentsAtom: "hosts" } }));
vi.mock("@lynxus-pro/client-runtime/state/runtime", () => ({ runAtomCommand: runtime.request }));
vi.mock("../bots/botPresence", () => ({ botPresence: { observe: runtime.observe } }));
vi.mock("./androidNotifications", () => ({ isLocalAgentMonitoringRunning: () => runtime.running }));
vi.mock("./localNotifications", () => ({ postLocalAgentAlerts: runtime.post }));

import { installLocalBotNotifications } from "./botLocalNotifications";

const snapshot = (at: number) => ({
  _tag: "Success",
  value: {
    status: "ready",
    draftScope: "grant",
    supportsTopics: true,
    messages: [],
    threads: [
      {
        id: "slack-topic-1234",
        title: "Private title",
        updatedAt: at,
        latestReplyAt: at,
        unread: true,
      },
    ],
  },
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  runtime.app.currentState = "active";
  runtime.running = false;
});
it("reuses the existing monitor to notify on Android while its background service is active", async () => {
  vi.useFakeTimers();
  runtime.platform.OS = "android";
  runtime.request.mockResolvedValue(snapshot(100));
  const stop = installLocalBotNotifications();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(runtime.post).toHaveBeenLastCalledWith([]);
    runtime.app.currentState = "background";
    runtime.request.mockResolvedValue(snapshot(200));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runtime.request).toHaveBeenCalledTimes(1);
    runtime.running = true;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runtime.post).toHaveBeenLastCalledWith([
      {
        title: "New Bot reply",
        data: {
          kind: "slack-dot-reply",
          environmentId: "paired-mac",
          topicId: "slack-topic-1234",
        },
      },
    ]);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runtime.post).toHaveBeenLastCalledWith([]);
  } finally {
    stop();
  }
  const polls = runtime.request.mock.calls.length;
  await vi.advanceTimersByTimeAsync(25_000);
  expect(runtime.request).toHaveBeenCalledTimes(polls);
});
it("does not pretend to receive background replies when iOS is suspended", async () => {
  vi.useFakeTimers();
  runtime.platform.OS = "ios";
  runtime.request.mockResolvedValue(snapshot(10));
  const stop = installLocalBotNotifications();
  try {
    await vi.advanceTimersByTimeAsync(0);
    runtime.app.currentState = "background";
    runtime.running = true;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runtime.request).toHaveBeenCalledTimes(1);
    runtime.app.currentState = "active";
    runtime.request.mockResolvedValue(snapshot(20));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runtime.post).toHaveBeenLastCalledWith([
      expect.objectContaining({ title: "New Bot reply" }),
    ]);
  } finally {
    stop();
  }
});
