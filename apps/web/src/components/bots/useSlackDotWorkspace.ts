import { AuthProvidersManageScope, ThreadId } from "@lynxus-pro/contracts";
import { readComposerDraftPrompt, useComposerDraftStore } from "../../composerDraftStore";
// @effect-diagnostics cryptoRandomUUID:off - The browser creates opaque per-send keys, outside an Effect runtime.
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentId } from "@lynxus-pro/contracts";
import { runAtomCommand } from "@lynxus-pro/client-runtime/state/runtime";
import { createSlackDotWorkspace } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";

import { mcpAppEnvironment } from "../../state/mcpApps";
import { useEnvironmentScope, useEnvironmentScopeDenied } from "../../state/session";

export function useSlackDotWorkspace(
  environmentId: EnvironmentId,
  enabled = true,
  previewReplies = false,
) {
  const [workspace] = useState(() =>
    createSlackDotWorkspace(
      () => crypto.randomUUID(),
      {
        read: (key) =>
          readComposerDraftPrompt({ environmentId, threadId: ThreadId.make(key) }) ?? undefined,
        write: (key, value) =>
          useComposerDraftStore
            .getState()
            .setPrompt({ environmentId, threadId: ThreadId.make(key) }, value),
      },
      previewReplies,
    ),
  );
  const registry = useContext(RegistryContext);
  // An open socket does not mean the saved environment's session scopes are loaded.
  // Keep observing them so the sidebar discovers its Bot without mounting Settings first.
  const probeEnvironmentId = previewReplies && enabled ? environmentId : null;
  const canProbe = useEnvironmentScope(probeEnvironmentId, AuthProvidersManageScope);
  const probeAccessDenied = useEnvironmentScopeDenied(probeEnvironmentId, AuthProvidersManageScope);
  const shouldStart = enabled && (!previewReplies || canProbe);
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- starts and disposes the Bot RPC polling subscription
  useEffect(() => {
    if (!shouldStart) return;
    return workspace.start(async (input) => {
      const options = { label: "bots:slack-dot", reportFailure: false, reportDefect: false };
      const result = await runAtomCommand(
        registry,
        mcpAppEnvironment.slackDot,
        { environmentId, input },
        options,
      );
      if (result._tag === "Success") return result.value;
      throw new Error("bot_rpc_unavailable");
    });
  }, [workspace, registry, environmentId, shouldStart]);
  const state = useSyncExternalStore(
    workspace.subscribe,
    workspace.getSnapshot,
    workspace.getSnapshot,
  );
  return { ...state, action: workspace, probeAccessDenied };
}
