import type { EnvironmentId } from "@lynxus-pro/contracts";
import { useLocation } from "@tanstack/react-router";
import { isElectron } from "../../env";
import { usePrimaryEnvironmentId } from "../../state/environments";

declare module "@tanstack/react-router" {
  interface HistoryState {
    desktopBotOpen?: boolean;
    desktopBotEnvironmentId?: EnvironmentId | null;
  }
}

/** Select the corresponding environment's Bot without navigating away from the current chat. */
export function useDesktopBotEnvironmentId(): EnvironmentId | null {
  const state = useLocation({ select: (location) => location.state });
  const primary = usePrimaryEnvironmentId();
  if (!isElectron) return null;
  return state.desktopBotEnvironmentId ?? (state.desktopBotOpen === true ? primary : null);
}

export function useDesktopBotSelected() {
  return useDesktopBotEnvironmentId() !== null;
}
