import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import type { EnvironmentId, EnvironmentMachineKind } from "@lynxus-pro/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";
import { BotIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useSlackDotWorkspace } from "./useSlackDotWorkspace";
import { useDesktopBotEnvironmentId } from "./desktopBotSelection";
import { cn } from "../../lib/utils";
import { DotMascotAvatar } from "./DotMascotAvatar";
import { botPresence, useBotPresence } from "./botPresence";

const denied = { status: "denied", threads: [], messages: [] } as const;

export function BotAvatar({
  url,
  className = "size-7",
}: {
  url?: string | undefined;
  className?: string;
}) {
  const [failed, setFailed] = useState<string>();
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground ${className}`}
    >
      {url && failed !== url ? (
        <img
          alt=""
          referrerPolicy="no-referrer"
          src={url}
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : (
        <BotIcon aria-hidden className="size-4" />
      )}
    </span>
  );
}

export function PinnedBotSession({
  environmentId,
  environmentLabel,
  environmentMachine = "server",
  connected = true,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel?: string | undefined;
  readonly environmentMachine?: EnvironmentMachineKind;
  readonly connected?: boolean;
}) {
  const { result, initialLoading, status, probeAccessDenied } = useSlackDotWorkspace(
    environmentId,
    connected,
    true,
  );
  const cached = useBotPresence().get(environmentId);
  const currentHref = useLocation({ select: ({ href }) => href });
  const navigate = useNavigate();
  const selected = useDesktopBotEnvironmentId() === environmentId;
  // On the first transport failure the workspace still carries its empty default result,
  // not a server response saying the grant was removed.
  const checked = connected && !initialLoading && status !== "disconnected";
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- persists observed server presence and unread state outside React
  useEffect(() => {
    if (probeAccessDenied) botPresence.observe(environmentId, denied);
    else if (checked) botPresence.observe(environmentId, result);
  }, [checked, environmentId, probeAccessDenied, result]);
  const authorized = result.status === "ready" || result.authorization === "ready";
  const revoked =
    checked &&
    (result.status === "denied" || (result.status === "unconfigured" && !result.authorization));
  if (probeAccessDenied || (!authorized && (!cached || revoked))) return null;
  const unread = cached !== undefined && cached.latest > cached.seen && !selected;
  return (
    <button
      type="button"
      disabled={!connected}
      data-pinned-bot-session=""
      aria-pressed={selected}
      onClick={() => {
        if (!selected)
          void navigate({
            href: currentHref,
            state: (prev) => ({
              ...prev,
              desktopBotOpen: false,
              desktopBotEnvironmentId: environmentId,
            }),
          });
      }}
      className={cn(
        "mx-1 flex w-[calc(100%-0.5rem)] items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-sm text-sidebar-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected
          ? "bg-sidebar-row-active font-semibold light:ring-1 light:ring-inset light:ring-sidebar-border/70"
          : "hover:bg-sidebar-row-hover",
      )}
    >
      <DotMascotAvatar fallback={<BotAvatar url={result.avatarUrl} />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">小D</span>
        {environmentLabel ? (
          <span className="flex min-w-0 items-center gap-1 text-xs font-normal text-muted-foreground">
            <EnvironmentMachineIcon
              kind={environmentMachine}
              aria-hidden
              data-bot-host-icon=""
              className="size-3 shrink-0"
            />
            <span className="truncate">{environmentLabel}</span>
          </span>
        ) : null}
      </span>
      <span className="sr-only">
        <T>Pinned conversation</T>
      </span>
      {unread ? (
        <span
          data-bot-unread=""
          className="flex size-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
        >
          <span className="sr-only">
            <T>Unread messages</T>
          </span>
        </span>
      ) : null}
    </button>
  );
}
