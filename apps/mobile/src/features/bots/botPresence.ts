import { createSlackDotPresence } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import type { SlackDotResult } from "@lynxus-pro/contracts";
import { File, Paths } from "expo-file-system";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

const recordFile = () => new File(Paths.document, "lynxus-bot-slots-v1.json");
export const botPresence = createSlackDotPresence(
  () => {
    const file = recordFile();
    return file.exists ? file.textSync() : null;
  },
  (value) => {
    const file = recordFile();
    if (!file.exists) file.create();
    file.writeSync(value);
  },
);

export const useBotPresence = () =>
  useSyncExternalStore(botPresence.subscribe, botPresence.snapshot, botPresence.snapshot);

export function useMarkBotVisible(
  environmentId: string,
  result: SlackDotResult,
  loaded: boolean,
  markTopicSeen?: () => void,
) {
  useEffect(() => {
    if (!loaded) return;
    const mark = (state: string | null | undefined) => {
      if (state !== "active") return;
      botPresence.observe(environmentId, result, true);
      markTopicSeen?.();
    };
    mark(AppState.currentState);
    const subscription = AppState.addEventListener("change", mark);
    return () => subscription.remove();
  }, [environmentId, loaded, result, markTopicSeen]);
}
