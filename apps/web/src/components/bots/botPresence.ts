import { createSlackDotPresence } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import type { SlackDotResult } from "@lynxus-pro/contracts";
import { useEffect, useSyncExternalStore } from "react";

const storageKey = "lynxus.bot-slots.v1";
export const botPresence = createSlackDotPresence(
  () => window.localStorage.getItem(storageKey),
  (value) => window.localStorage.setItem(storageKey, value),
);

export const useBotPresence = () =>
  useSyncExternalStore(botPresence.subscribe, botPresence.snapshot, botPresence.snapshot);

export function useMarkBotVisible(
  environmentId: string,
  result: SlackDotResult,
  loaded: boolean,
  markTopicSeen?: () => void,
) {
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- Track browser visibility when updating the external Bot read markers.
  useEffect(() => {
    if (!loaded) return;
    const mark = () => {
      if (document.visibilityState !== "visible") return;
      botPresence.observe(environmentId, result, true);
      markTopicSeen?.();
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [environmentId, loaded, result, markTopicSeen]);
}
