import type { EnvironmentId } from "@lynxus-pro/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { isElectron } from "../../env";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { DesktopBotAuthorization } from "./DesktopBotAuthorization";
import { useSlackDotWorkspace } from "./useSlackDotWorkspace";

export function DesktopBotSettingsSection() {
  const id = usePrimaryEnvironmentId();
  return isElectron && id ? <BotConnectionCard key={id} id={id} /> : null;
}
function BotConnectionCard({ id }: { id: EnvironmentId }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { result, action } = useSlackDotWorkspace(id);
  const connected = result.authorization === "ready";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <SettingsSection id="bot-connection" title={gt("Bots")}>
        <SettingsRow
          title="小D"
          description={connected ? gt("Connected") : gt("Not connected")}
          control={
            <DialogTrigger render={<Button variant="outline" size="sm" />}>
              <T>Connection details</T>
            </DialogTrigger>
          }
        />
      </SettingsSection>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>Bot connection</T> · 小D
          </DialogTitle>
          <DialogDescription>
            <T>
              After authorization, this conversation is pinned to the top of Chats. Access
              credentials stay on this Desktop.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <DesktopBotAuthorization
            state={result}
            authorize={action.authorize}
            disconnect={action.disconnect}
            cancel={action.cancelAuthorization}
          />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
