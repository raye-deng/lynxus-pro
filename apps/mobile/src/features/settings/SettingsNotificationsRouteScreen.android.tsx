import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as Notifications from "expo-notifications";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as Dialog from "../../components/ui/Dialog";
import { AppText } from "../../components/ui/AppText";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { makePermissionStatusAtom } from "../../lib/permissionStatusAtom";
import { runtime } from "../../lib/runtime";
import {
  isLocalAgentMonitoringRunning,
  setLocalAgentMonitoring,
  supportsLocalAgentMonitoring,
} from "../agent-awareness/androidNotifications";
import { requestAgentNotificationPermission } from "../agent-awareness/notificationPermissions";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

const permissionAtom = makePermissionStatusAtom<"checking" | "enabled" | "disabled">({
  label: "mobile:local-notification-permission",
  initial: "checking",
  read: async () => {
    try {
      return (await Notifications.getPermissionsAsync()).granted ? "enabled" : "disabled";
    } catch {
      return "disabled";
    }
  },
});

export function SettingsNotificationsRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const permission = useAtomValue(permissionAtom);
  const setPermission = useAtomSet(permissionAtom);
  const [monitoring, setMonitoring] = useState(isLocalAgentMonitoringRunning);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setMonitoring(isLocalAgentMonitoringRunning());
    });
    return () => subscription.remove();
  }, []);

  const openSettings = () => {
    void Linking.openSettings().catch(() =>
      Dialog.alert(gt("Couldn't open Settings"), gt("Use system Settings to manage this app's notifications.")),
    );
  };

  async function ensurePermission(): Promise<boolean> {
    try {
      const result = await runtime.runPromise(requestAgentNotificationPermission);
      if (result.type === "granted") {
        setPermission("enabled");
        return true;
      }
      setPermission("disabled");
      if (result.type === "denied" && !result.canAskAgain) {
        Dialog.alert(gt("Notifications disabled"), gt("Open Settings to allow notifications."), [
          { text: gt("Cancel"), style: "cancel" },
          { text: gt("Open Settings"), onPress: openSettings },
        ]);
      }
    } catch {
      Dialog.alert(gt("Notifications unavailable"), gt("Could not request notification permission."));
    }
    return false;
  }

  async function changeMonitoring(enabled: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (enabled && !(await ensurePermission())) return;
      if (!(await setLocalAgentMonitoring(enabled))) {
        Dialog.alert(gt("Background monitoring unavailable"), gt("Open the app and try again."));
        return;
      }
      // Service startup is asynchronous. Display the actual state, not merely command acceptance.
      for (let attempt = 0; attempt < 8 && isLocalAgentMonitoringRunning() !== enabled; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 125));
      }
      const running = isLocalAgentMonitoringRunning();
      setMonitoring(running);
      if (enabled && !running) {
        Dialog.alert(gt("Background monitoring unavailable"), gt("Android did not start the background service."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsScreen title={gt("Notifications")}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-5 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title={gt("Agent activity")}>
          <SettingsSwitchRow
            icon="bell.badge"
            label={gt("Device Notifications")}
            subtitle={gt("Alerts for approvals, input requests and task results, without a cloud account.")}
            disabled={permission === "checking" || busy}
            value={permission === "enabled"}
            onValueChange={(enabled) => {
              if (enabled) void ensurePermission();
              else openSettings();
            }}
          />
          {supportsLocalAgentMonitoring() ? (
            <SettingsSwitchRow
              icon="bolt.circle"
              label={gt("Background monitoring")}
              subtitle={gt("Keep connected environments monitored with a visible system notification. Android can stop the service.")}
              disabled={busy}
              value={monitoring}
              onValueChange={(enabled) => void changeMonitoring(enabled)}
            />
          ) : null}
        </SettingsSection>
        <AppText className="text-sm leading-5 text-foreground-muted">
          {gt("Alerts need a connection to the environment. They stop if Android stops the app or the background service.")}
        </AppText>
      </ScrollView>
    </SettingsScreen>
  );
}
