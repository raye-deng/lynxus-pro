import { createFileRoute } from "@tanstack/react-router";
import { DesktopBotSettingsSection } from "../components/bots/DesktopBotSettingsSection";
import { ConnectionsSettings } from "../components/settings/ConnectionsSettings";

function SettingsConnectionsRoute() {
  return <ConnectionsSettings view="environments" botSettings={<DesktopBotSettingsSection />} />;
}

export const Route = createFileRoute("/_chat/settings/connections")({
  component: SettingsConnectionsRoute,
});
