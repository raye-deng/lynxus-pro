import type { SlackDotInput } from "@lynxus-pro/contracts";
import { expect, it, vi } from "vite-plus/test";
import { render, stubGlobal } from "../../../test/render";
import { DesktopBotAuthorization } from "./DesktopBotAuthorization";

it("opens the verified Slack consent page from Desktop only after the user submits the settings", async () => {
  const openExternal = vi.fn(async () => true);
  using _bridge = stubGlobal("desktopBridge", { openExternal });
  const authorize = vi.fn(
    async (_value: SlackDotInput) => "https://slack.com/oauth/v2/authorize?state=simulated",
  );
  const noop = async () => {};
  await using screen = await render(
    <DesktopBotAuthorization
      state={{ status: "unconfigured", threads: [], messages: [] }}
      authorize={authorize}
      disconnect={noop}
      cancel={noop}
    />,
  );
  await screen.getByLabelText("Slack app Client ID").fill("1234567.1234568");
  await screen.getByLabelText("Workspace ID").fill("T1234567");
  await screen.getByLabelText("Direct message ID").fill("D1234567");
  await screen.getByLabelText("Bot user ID").fill("UDOT1234");
  expect(openExternal).not.toHaveBeenCalled();
  expect(
    screen.getByRole("checkbox", { name: "Allow sending files to this Bot" }).elements(),
  ).toHaveLength(0);
  await screen.getByRole("button", { name: "Authorize" }).click();
  await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
  expect(authorize).toHaveBeenCalledWith({
    action: "authorize",
    clientId: "1234567.1234568",
    team: "T1234567",
    channel: "D1234567",
    dot: "UDOT1234",
    allowPairedDevices: true,
    includeMedia: true,
    allowFileUpload: true,
  });
  expect(screen.container.querySelector("a")).toBeNull();
});
