import {
  AUTO_GOAL_MAX_CONTINUATIONS,
  autoGoalContinuationText,
  CommandId,
  MessageId,
  parseGoalCommand,
  type OrchestrationV2Command,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ProviderGoal,
  type OrchestrationV2ThreadProjection,
  type ThreadId,
} from "@lynxus-pro/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import * as KeyedLock from "@lynxus-pro/shared/KeyedLock";

import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

export type AutoGoalRecords = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runs" | "messages" | "runtimeRequests" | "subagents" | "providerThreads"
>;

type RunUpdate = Extract<
  OrchestrationV2DomainEvent,
  { readonly type: "run.created" | "run.updated" }
>;

const TERMINAL_TASKS = new Set(["completed", "failed", "cancelled", "interrupted"]);

const goalUpdate = (
  threadId: ThreadId,
  commandId: string,
  autoGoal: OrchestrationV2ProviderGoal | null,
): OrchestrationV2Command => ({
  type: "thread.metadata.update",
  commandId: CommandId.make(commandId),
  threadId,
  autoGoal,
});

/** What a run change does to its thread's automatic goal. Command ids make repeats no-ops. */
export function autoGoalCommands(
  event: RunUpdate,
  records: AutoGoalRecords,
  enabled: boolean,
): ReadonlyArray<OrchestrationV2Command> {
  const { thread, runs } = records;
  const goal = thread.autoGoal;
  if (goal == null) return [];
  const run = event.payload;
  const key = `${thread.id}:${run.id}`;
  if (event.type === "run.created") {
    const message = records.messages.find((candidate) => candidate.id === run.userMessageId);
    if (message?.createdBy !== "user") return [];
    const command = parseGoalCommand(message);
    // Setting a native goal replaces ours; a finished goal leaves with the next request.
    if (command?.type === "clear" || command?.type === "set" || goal.status === "complete") {
      return [goalUpdate(thread.id, `auto-goal-clear:${key}`, null)];
    }
    return command?.type === "pause" && goal.status === "active"
      ? [goalUpdate(thread.id, `auto-goal-pause:${key}`, { ...goal, status: "paused" })]
      : [];
  }
  if (goal.status !== "active") return [];
  // A newer run, or one still going, decides instead.
  if (runs.some((other) => other.ordinal > run.ordinal && other.queueHeld !== true)) return [];
  if (
    runs.some((other) => ["preparing", "starting", "running", "waiting"].includes(other.status))
  ) {
    return [];
  }
  if (run.status === "interrupted" || run.status === "failed") {
    return [
      goalUpdate(thread.id, `auto-goal-stop:${key}`, {
        ...goal,
        status: "paused",
        lastCheck: run.status === "failed" ? "The last turn failed." : "Stopped.",
      }),
    ];
  }
  if (
    run.status !== "completed" ||
    !enabled ||
    thread.archivedAt !== null ||
    thread.deletedAt !== null ||
    thread.settledOverride === "settled" ||
    thread.interactionMode === "plan" ||
    runs.some((other) => other.status === "queued") ||
    records.runtimeRequests.some((request) => request.status === "pending") ||
    // Delegated and background work wake the thread themselves.
    records.subagents.some(
      (task) => task.origin === "app_owned" && !TERMINAL_TASKS.has(task.status),
    ) ||
    records.providerThreads.some(
      (candidate) =>
        candidate.id === thread.activeProviderThreadId &&
        (candidate.pendingBackgroundTasks?.length ?? 0) > 0,
    )
  ) {
    return [];
  }
  const checks = goal.checks ?? 0;
  if (checks >= AUTO_GOAL_MAX_CONTINUATIONS) {
    return [
      goalUpdate(thread.id, `auto-goal-limit:${key}`, {
        ...goal,
        status: "paused",
        lastCheck: `Paused after ${AUTO_GOAL_MAX_CONTINUATIONS} continuations.`,
      }),
    ];
  }
  return [
    goalUpdate(thread.id, `auto-goal-count:${key}`, { ...goal, checks: checks + 1 }),
    {
      type: "message.dispatch",
      commandId: CommandId.make(`auto-goal-continue:${key}`),
      threadId: thread.id,
      messageId: MessageId.make(`message:auto-goal:${key}`),
      text: autoGoalContinuationText(goal.objective),
      attachments: [],
      dispatchMode: { type: "queue_after_active" },
      createdBy: "agent",
      creationSource: "server",
    },
  ];
}

export class AutoGoalReactor extends Context.Service<
  AutoGoalReactor,
  { readonly start: () => Effect.Effect<void, never, Scope.Scope> }
>()("lynxus-pro/orchestration-v2/AutoGoalReactor") {}

const make = Effect.gen(function* () {
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;

  const handle = Effect.fnUntraced(function* (event: RunUpdate) {
    const thread = yield* projections.getThread(event.threadId);
    if (thread.autoGoal == null) return;
    const records = yield* projections.getThreadRecords(event.threadId, [
      "runs",
      "messages",
      "runtimeRequests",
      "subagents",
      "providerThreads",
    ]);
    const { autoGoals } = yield* settings.getSettings;
    for (const command of autoGoalCommands(event, records, autoGoals)) {
      yield* engine.dispatch(command);
    }
  });

  const start: AutoGoalReactor["Service"]["start"] = Effect.fn("AutoGoalReactor.start")(
    function* () {
      const reactions = yield* KeyedLock.makeRunner<ThreadId>();
      yield* forkParked(
        Stream.runForEach(engine.streamDomainEvents, (event) =>
          event.type === "run.created" || event.type === "run.updated"
            ? reactions.run(
                event.threadId,
                handle(event).pipe(
                  Effect.catchCause((cause) =>
                    Effect.logWarning("orchestration-v2.auto-goal.failed", {
                      threadId: event.threadId,
                      cause,
                    }),
                  ),
                ),
              )
            : Effect.void,
        ),
      );
    },
  );

  return AutoGoalReactor.of({ start });
});

export const layer = Layer.effect(AutoGoalReactor, make);
