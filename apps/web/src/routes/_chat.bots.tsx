import { createFileRoute, redirect } from "@tanstack/react-router";
import { isElectron } from "../env";

// Support old bookmarks without a separate Bot page.
export const Route = createFileRoute("/_chat/bots")({
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true, state: { desktopBotOpen: isElectron } });
  },
});
