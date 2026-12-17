import { OrchestrationV2ProviderGoal, OrchestratorMcpFailure } from "@lynxus-pro/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

// It changes only the caller's own goal, so it needs no approval; plan mode is refused in the handler.
const GoalTool = Tool.make("lynxus_goal", {
  description:
    "Keep working across turns on a task the user asked you to execute. Not for agents with a native goal tool. Call start early when the task has a concrete end state and needs several steps or turns; Lynxus Pro then continues you after each turn until you finish, up to a limit. Never for questions, planning, delegated assignments, or work blocked on a user decision. Call complete only after verifying the result, blocked when only the user can unblock it, clear when the user drops the task.",
  parameters: Schema.Struct({
    action: Schema.Literals(["start", "complete", "blocked", "clear"]),
    objective: Schema.optional(
      Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000)).annotate({
        description: "start: the end state, within the user's requested scope.",
      }),
    ),
    reason: Schema.optional(
      Schema.String.check(Schema.isMaxLength(500)).annotate({
        description: "complete: what verified it. blocked: what the user must do.",
      }),
    ),
  }),
  success: Schema.Struct({ goal: Schema.NullOr(OrchestrationV2ProviderGoal) }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ServerSettings.ServerSettingsService,
  ],
})
  .annotate(Tool.Title, "Track a goal")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const GoalToolkit = Toolkit.make(GoalTool);
