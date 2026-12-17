import {
  CommandId,
  isDelegatedAppThread,
  OrchestratorMcpFailure,
  type OrchestrationV2ProviderGoal,
  type OrchestrationV2ThreadProjection,
} from "@lynxus-pro/contracts";
import * as Effect from "effect/Effect";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { GoalToolkit } from "./tools.ts";

export type GoalRecords = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runs" | "messages" | "providerThreads"
>;

/** Why this turn may not start an automatic goal, or null when it may. */
export function autoGoalRefusal(records: GoalRecords): string | null {
  const { thread } = records;
  const provider = records.providerThreads.find(
    (candidate) => candidate.id === thread.activeProviderThreadId,
  );
  if (provider?.driver === "codex") return "Codex has native goals. Use create_goal instead.";
  if (isDelegatedAppThread(thread) || thread.workflowRun !== undefined) {
    return "Delegated and workflow threads do not take automatic goals.";
  }
  if (thread.interactionMode === "plan") return "Plan mode does not take automatic goals.";
  if (thread.autoGoal != null && thread.autoGoal.status !== "complete") {
    return "This thread already has a goal.";
  }
  if (provider?.goal != null && provider.goal.status !== "complete") {
    return "This thread already has a provider goal.";
  }
  const run = records.runs.findLast((candidate) =>
    ["starting", "running", "waiting"].includes(candidate.status),
  );
  const message = records.messages.find((candidate) => candidate.id === run?.userMessageId);
  return message?.createdBy === "user" &&
    (message.creationSource === "web" || message.creationSource === "mobile") &&
    message.senderThreadId === undefined &&
    message.scheduledTaskId === undefined
    ? null
    : "Only a task the user sent directly can start an automatic goal.";
}

const refuse = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

const handlers = {
  lynxus_goal: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      if (scope.thread === undefined) return yield* refuse("Goals belong to a thread.");
      const threadId = scope.thread.threadId;
      const threads = yield* ThreadManagementService.ThreadManagementService;
      const orchestrationFailure = (error: { readonly message: string }) =>
        new OrchestratorMcpFailure({ code: "orchestration_error", message: error.message });
      const records = yield* threads
        .getThreadRecords(threadId, ["runs", "messages", "providerThreads"])
        .pipe(Effect.mapError(orchestrationFailure));
      const current = records.thread.autoGoal ?? null;
      let goal: OrchestrationV2ProviderGoal | null;
      if (input.action === "start") {
        const settings = yield* ServerSettings.ServerSettingsService;
        const { autoGoals } = yield* settings.getSettings.pipe(
          Effect.mapError(orchestrationFailure),
        );
        if (!autoGoals) return yield* refuse("Automatic goals are turned off on this server.");
        const refusal = autoGoalRefusal(records);
        if (refusal !== null) return yield* refuse(refusal);
        const objective = input.objective?.trim();
        if (!objective) return yield* refuse("start needs an objective.");
        goal = { objective, status: "active", checks: 0, managed: true };
      } else {
        if (current === null) return yield* refuse("This thread has no automatic goal.");
        goal =
          input.action === "clear"
            ? null
            : {
                ...current,
                status: input.action === "complete" ? "complete" : "blocked",
                ...(input.reason === undefined ? {} : { lastCheck: input.reason }),
              };
      }
      const runId = records.runs.at(-1)?.id ?? threadId;
      yield* threads
        .dispatch({
          type: "thread.metadata.update",
          commandId: CommandId.make(`auto-goal-${input.action}:${threadId}:${runId}`),
          threadId,
          autoGoal: goal,
        })
        .pipe(Effect.mapError(orchestrationFailure));
      return { goal };
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof GoalToolkit.tools>;

export const layer = McpToolAccess.toLayer(GoalToolkit, handlers);
