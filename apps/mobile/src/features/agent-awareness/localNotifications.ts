import * as Notifications from "expo-notifications";
import { msg } from "gt-react-native";
import { Platform } from "react-native";

import { m } from "../../i18n/messages";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentThreadShells } from "../../state/threads";
import {
  localAgentNoticeBody,
  localNoticeForChange,
  type LocalNoticeSnapshot,
} from "./localNotificationEvents";

const noticeTitles = {
  approval: msg("Agent approval needed"),
  input: msg("Agent input needed"),
  completed: msg("Agent task complete"),
  failed: msg("Agent task failed"),
} as const;

export function installLocalAgentNotifications(): () => void {
  if (Platform.OS !== "android") return () => {};
  let previous = new Map<string, LocalNoticeSnapshot>();
  let since = Date.now();
  // Reuses the authenticated connections the app already has. No cloud account or device token.
  return appAtomRegistry.subscribe(
    environmentThreadShells.threadShellsAtom,
    (threads) => {
      const observedAt = Date.now();
      const next = new Map<string, LocalNoticeSnapshot>();
      const notices = threads.flatMap((thread) => {
        if (thread.archivedAt !== null || thread.deletedAt !== null) return [];
        const key = JSON.stringify([thread.environmentId, thread.id]);
        const snapshot = {
          runId: thread.latestRun?.runId ?? null,
          runStatus: thread.latestRun?.status ?? null,
          completedAt: thread.latestRun?.completedAt ?? null,
          needsApproval: thread.hasPendingApprovals,
          needsInput: thread.hasPendingUserInput,
        };
        next.set(key, snapshot);
        const notice = localNoticeForChange(previous.get(key), snapshot, since);
        return notice === null ? [] : [{ thread, notice }];
      });
      previous = next;
      since = observedAt;
      if (notices.length === 0) return;
      void postLocalAgentAlerts(
        notices.map(({ thread, notice }) => ({
          title: m(noticeTitles[notice]),
          sessionTitle: thread.title,
          data: { environmentId: thread.environmentId, threadId: thread.id },
        })),
      ).catch((error) => {
        if (__DEV__)
          console.warn("[local-notifications] Could not post an agent notification", error);
      });
    },
    { immediate: true },
  );
}

export async function postLocalAgentAlerts(
  notices: ReadonlyArray<{
    readonly title: string;
    readonly sessionTitle?: string;
    readonly data: Record<string, string>;
  }>,
): Promise<void> {
  if (notices.length === 0) return;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;
  const android = Platform.OS === "android";
  if (android) {
    await Notifications.setNotificationChannelAsync("agent-alerts", {
      name: m(msg("Agent alerts")),
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  await Promise.all(
    notices.map(({ title, sessionTitle, data }) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title,
          // Display the session name, never individual message contents.
          body: localAgentNoticeBody(sessionTitle, m(msg("Open Lynxus Pro to view the session."))),
          data,
        },
        trigger: android ? { channelId: "agent-alerts" } : null,
      }),
    ),
  );
}
