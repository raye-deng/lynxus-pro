// @effect-diagnostics globalTimers:off - The app-lifetime installer owns and clears this polling interval.
import { runAtomCommand } from "@lynxus-pro/client-runtime/state/runtime";
import { msg } from "gt-react-native";
import { AppState, Platform } from "react-native";
import { m } from "../../i18n/messages";
import { appAtomRegistry } from "../../state/atom-registry";
import { mcpAppEnvironment } from "../../state/mcpApps";
import { workspaceConnections } from "../../state/workspace";
import { botPresence } from "../bots/botPresence";
import { isLocalAgentMonitoringRunning } from "./androidNotifications";
import { createBotLocalNoticeTracker } from "./botLocalNoticeEvents";
import { postLocalAgentAlerts } from "./localNotifications";

const options = {
  label: "bots:local-notifications",
  reportFailure: false,
  reportDefect: false,
} as const;

/** One monitor serves both sidebar availability and notifications, including when the sidebar unmounts. */
export function installLocalBotNotifications(): () => void {
  if (Platform.OS !== "android" && Platform.OS !== "ios") return () => {};
  const observe = createBotLocalNoticeTracker();
  let disposed = false;
  const inFlight = new Set<string>();
  const canPoll = () =>
    AppState.currentState === "active" ||
    (Platform.OS === "android" && isLocalAgentMonitoringRunning());

  const connected = () =>
    appAtomRegistry
      .get(workspaceConnections.environmentsAtom)
      .filter(
        (environment) => environment.isEnabled && environment.connectionState === "connected",
      );
  async function pollEnvironment(
    environmentId: ReturnType<typeof connected>[number]["environmentId"],
  ) {
    if (inFlight.has(environmentId)) return;
    inFlight.add(environmentId);
    try {
      const result = await runAtomCommand(
        appAtomRegistry,
        mcpAppEnvironment.slackDot,
        {
          environmentId,
          input: { action: "list", previewReplies: true },
        },
        options,
      );
      if (
        disposed ||
        result._tag !== "Success" ||
        !connected().some((environment) => environment.environmentId === environmentId)
      )
        return;
      botPresence.observe(environmentId, result.value);
      if (!canPoll()) return;
      await postLocalAgentAlerts(
        observe(environmentId, result.value).map((data) => ({
          title: m(msg("New Bot reply")),
          data: { ...data },
        })),
      );
    } catch (error) {
      if (__DEV__) console.warn("[local-notifications] Could not post a Bot notification", error);
    } finally {
      inFlight.delete(environmentId);
    }
  }
  function poll() {
    if (disposed || !canPoll()) return;
    // A slow or offline host must not hold the other environments' notification cadence.
    for (const { environmentId } of connected()) void pollEnvironment(environmentId);
  }

  const release = appAtomRegistry.subscribe(
    workspaceConnections.environmentsAtom,
    () => void poll(),
    {
      immediate: true,
    },
  );
  const listener = AppState.addEventListener("change", (state) => {
    if (state === "active") void poll();
  });
  const timer = setInterval(() => void poll(), 25_000);
  return () => {
    disposed = true;
    clearInterval(timer);
    listener.remove();
    release();
  };
}
