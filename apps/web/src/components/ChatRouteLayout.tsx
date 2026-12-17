import { Outlet } from "@tanstack/react-router";

import { DesktopBotThreadPane } from "./bots/BotPage";
import { useDesktopBotEnvironmentId } from "./bots/desktopBotSelection";
import { ThreadRouteView } from "./ThreadRouteView";
import { GlobalVoiceInputIndicator } from "./chat/GlobalVoiceInputIndicator";
import { SidebarInset } from "./ui/sidebar";
import { ThreadLinkPrompt } from "./promptLinks/ThreadLinkPrompt";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";

export function ChatRouteLayout() {
  // Render both routes here so draft promotion keeps the same ChatView mounted.
  const { shownTarget, modalOpen } = useShownThreadRouteTarget();
  const botEnvironmentId = useDesktopBotEnvironmentId();
  const botSelected = botEnvironmentId !== null && !modalOpen;
  return (
    <>
      {shownTarget?.kind === "server" && !modalOpen && !botSelected ? (
        <ThreadLinkPrompt threadRef={shownTarget.threadRef} />
      ) : null}
      {botSelected ? (
        <DesktopBotThreadPane environmentId={botEnvironmentId} />
      ) : shownTarget ? (
        <ThreadRouteView target={shownTarget} background={modalOpen} />
      ) : modalOpen ? (
        <SidebarInset className="h-dvh" />
      ) : (
        <Outlet />
      )}
      {modalOpen ? <Outlet /> : null}
      <GlobalVoiceInputIndicator hidden={modalOpen || botSelected} />
    </>
  );
}
