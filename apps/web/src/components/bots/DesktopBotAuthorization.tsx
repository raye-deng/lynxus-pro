import { T, useGT } from "gt-react";
import { useState } from "react";
import type { SlackDotInput, SlackDotResult } from "@lynxus-pro/contracts";
import { ensureLocalApi } from "../../localApi";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

type Input = Extract<SlackDotInput, { action: "authorize" }>;
export function DesktopBotAuthorization({
  state,
  authorize,
  disconnect,
  cancel,
}: {
  readonly state: SlackDotResult;
  readonly authorize: (input: Input) => Promise<string>;
  readonly disconnect: () => Promise<void>;
  readonly cancel: () => Promise<void>;
}) {
  const gt = useGT();
  const [edit, setEdit] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  if (!window.desktopBridge) return null;
  const pending = state.authorization === "authorizing";
  if (state.authorization === "ready" && !edit) {
    return (
      <div className="mt-3 flex justify-start gap-2">
        <Button variant="outline" onClick={() => setEdit(true)}>
          <T>Reconnect</T>
        </Button>
        <Button variant="ghost" onClick={() => void disconnect().catch(() => setError(true))}>
          <T>Disconnect</T>
        </Button>
        {error ? (
          <span role="alert">
            <T>Could not disconnect.</T>
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (sending || pending) return;
        const data = new FormData(event.currentTarget);
        const field = (key: string) => String(data.get(key) ?? "").trim();
        setSending(true);
        setError(false);
        void authorize({
          action: "authorize",
          clientId: field("clientId"),
          team: field("workspace"),
          channel: field("dm"),
          dot: field("botUser"),
          allowPairedDevices: data.has("paired"),
          includeMedia: data.has("media"),
          allowFileUpload: true, // Keep older Desktop servers requesting Slack’s file scope.
        })
          .then(async (url) => {
            const verified = new URL(url);
            if (
              verified.origin !== "https://slack.com" ||
              verified.pathname !== "/oauth/v2/authorize"
            ) {
              throw new Error("authorization_url");
            }
            await ensureLocalApi().shell.openExternal(verified.href);
            setEdit(false);
          })
          .catch(() => setError(true))
          .finally(() => setSending(false));
      }}
    >
      <fieldset disabled={pending || sending} className="grid grid-cols-2 gap-3">
        {(
          [
            ["clientId", gt("Slack app Client ID"), "[0-9]+\\.[0-9]+"],
            ["workspace", gt("Workspace ID"), "T[A-Z0-9]+"],
            ["dm", gt("Direct message ID"), "D[A-Z0-9]+"],
            ["botUser", gt("Bot user ID"), "[UW][A-Z0-9]+"],
          ] as const
        ).map(([name, label, pattern]) => (
          <label key={name} className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
            {label}
            <Input
              name={name}
              required
              pattern={pattern}
              maxLength={48}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0"
            />
          </label>
        ))}
        <label className="col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" name="paired" defaultChecked />
          <T>Allow trusted paired devices to use this Bot connection</T>
        </label>
        <label className="col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" name="media" defaultChecked />
          <T>Also show images and the Slack avatar</T>
        </label>
      </fieldset>
      {error || state.authorization === "failed" ? (
        <p role="alert" className="text-sm text-destructive">
          <T>
            Authorization could not be completed. Check the app and direct message IDs, or try
            again.
          </T>
        </p>
      ) : null}
      {pending ? (
        <p role="status" className="text-sm text-muted-foreground">
          <T>Complete authorization in the browser, then return here.</T>
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={sending || pending}>
          <T>Authorize</T>
        </Button>
        {pending ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void cancel().catch(() => setError(true))}
          >
            <T>Cancel</T>
          </Button>
        ) : null}
      </div>
    </form>
  );
}
