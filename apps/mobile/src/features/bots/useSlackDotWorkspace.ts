import { ThreadId } from "@lynxus-pro/contracts";
import { scopedThreadKey } from "@lynxus-pro/client-runtime/environment";
import { getComposerDraftSnapshot, setComposerDraftText } from "../../state/use-composer-drafts";
import { uuidv4 } from "../../lib/uuid";
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentId } from "@lynxus-pro/contracts";
import { runAtomCommand } from "@lynxus-pro/client-runtime/state/runtime";
import { createSlackDotWorkspace } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";

import { mcpAppEnvironment } from "../../state/mcpApps";

export function useSlackDotWorkspace(environmentId: EnvironmentId, enabled = true) {
  const [workspace] = useState(() =>
    createSlackDotWorkspace(
      uuidv4,
      {
        read: (key) =>
          getComposerDraftSnapshot(scopedThreadKey({ environmentId, threadId: ThreadId.make(key) }))
            .text,
        write: (key, value) =>
          setComposerDraftText(
            scopedThreadKey({ environmentId, threadId: ThreadId.make(key) }),
            value,
          ),
      },
      false,
      { retainHistoryOnRefreshFailure: true },
    ),
  );
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (!enabled) return;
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
  }, [workspace, registry, environmentId, enabled]);
  const state = useSyncExternalStore(
    workspace.subscribe,
    workspace.getSnapshot,
    workspace.getSnapshot,
  );
  return { ...state, action: workspace };
}
