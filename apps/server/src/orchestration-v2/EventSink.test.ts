import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  type OrchestrationV2AppThread,
} from "@lynxus-pro/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as NewSkillDefaults from "../persistence/NewSessionSkillDefaults.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as EventSink from "./EventSink.ts";
import * as EventStore from "./EventStore.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const layer = EventSink.layer.pipe(
  Layer.provideMerge(Layer.merge(EventStore.layer, ProjectionStore.layer)),
  Layer.provideMerge(NewSkillDefaults.layer),
  Layer.provide(Sqlite.layerMemory),
);

it.effect("rejects a planned fork whose source was deleted before it committed", () =>
  Effect.gen(function* () {
    const sink = yield* EventSink.EventSinkV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const now = yield* DateTime.now;
    const sourceId = ThreadId.make("fork-source");
    const targetId = ThreadId.make("fork-target");
    const providerInstanceId = ProviderInstanceId.make("codex");
    const source: OrchestrationV2AppThread = {
      id: sourceId,
      projectId: ProjectId.make("project"),
      title: "Source",
      createdBy: "user",
      creationSource: "web",
      providerInstanceId,
      modelSelection: { instanceId: providerInstanceId, model: "gpt-5" },
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      activeProviderThreadId: null,
      lineage: { rootThreadId: sourceId, parentThreadId: null, relationshipToParent: null },
      forkedFrom: null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      deletedAt: null,
      settledOverride: null,
      settledAt: null,
      snoozedUntil: null,
      snoozedAt: null,
      lastVisitedAt: null,
    };
    yield* sink.write({
      events: [
        {
          id: EventId.make("source-created"),
          type: "thread.created",
          threadId: sourceId,
          occurredAt: now,
          payload: source,
        },
      ],
    });
    const plannedFork = {
      commandId: CommandId.make("fork"),
      commandType: "thread.fork",
      threadId: targetId,
      acceptedAt: now,
      effects: [],
      events: [
        {
          id: EventId.make("fork-created"),
          type: "thread.created" as const,
          threadId: targetId,
          occurredAt: now,
          payload: {
            ...source,
            id: targetId,
            forkedFrom: { type: "run" as const, threadId: sourceId, runId: RunId.make("run") },
          },
        },
      ],
    };
    yield* sink.write({
      events: [
        {
          id: EventId.make("source-deleted"),
          type: "thread.deleted",
          threadId: sourceId,
          occurredAt: now,
          payload: { ...source, deletedAt: now },
        },
      ],
    });
    const rejected = yield* sink.commitCommand(plannedFork);
    assert.equal(rejected.receipt.status, "rejected");
    assert.isFalse(rejected.committed);
    const replayed = yield* sink.commitCommand(plannedFork);
    assert.deepEqual(replayed.receipt, rejected.receipt);
    assert.isFalse(replayed.committed);
    const missing = yield* projections.getThread(targetId).pipe(Effect.flip);
    assert.instanceOf(missing, ProjectionStore.ProjectionStoreThreadNotFoundError);
  }).pipe(Effect.provide(layer)),
);

it.effect("captures new-session defaults inside the accepting commit only", () =>
  Effect.gen(function* () {
    const sink = yield* EventSink.EventSinkV2;
    const defaults = yield* NewSkillDefaults.NewSessionSkillDefaults;
    const now = yield* DateTime.now;
    const projectId = ProjectId.make("skills-project");
    const driver = "codex" as const;
    const instanceId = ProviderInstanceId.make("codex-skills");
    const plan = (name: string, fresh: boolean) => {
      const threadId = ThreadId.make(name);
      const thread: OrchestrationV2AppThread = {
        id: threadId,
        projectId,
        title: name,
        createdBy: "user",
        creationSource: "web",
        providerInstanceId: instanceId,
        modelSelection: { instanceId, model: "gpt-5" },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        activeProviderThreadId: null,
        lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
        forkedFrom: null,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        deletedAt: null,
        settledOverride: null,
        settledAt: null,
        snoozedUntil: null,
        snoozedAt: null,
        lastVisitedAt: null,
      };
      return {
        snapshot: { threadId, instanceId, projectId, driver },
        command: {
          commandId: CommandId.make(name),
          commandType: "thread.create",
          threadId,
          acceptedAt: now,
          effects: [],
          ...(fresh ? { captureNewSessionSkillDefaults: driver } : {}),
          events: [
            {
              id: EventId.make(name),
              type: "thread.created" as const,
              threadId,
              occurredAt: now,
              payload: thread,
            },
          ],
        },
      };
    };
    const provider = { instanceId, projectId: null, driver };
    const project = { instanceId, projectId, driver };
    const imported = plan("existing-imported", false);
    const first = plan("first", true);
    const second = plan("second", true);
    yield* defaults.write(provider, 0, ["/home/shared/SKILL.md"]);
    yield* defaults.write(project, 0, [".agents/skills/a/SKILL.md"]);
    assert.isTrue((yield* sink.commitCommand(imported.command)).committed);
    assert.isTrue((yield* sink.commitCommand(first.command)).committed);
    yield* defaults.write(provider, 1, []);
    assert.isTrue((yield* sink.commitCommand(second.command)).committed);
    assert.isFalse((yield* sink.commitCommand(first.command)).committed);
    assert.isNull(yield* defaults.snapshot(imported.snapshot));
    assert.deepEqual(yield* defaults.snapshot(first.snapshot), {
      globalDenied: ["/home/shared/SKILL.md"],
      projectDenied: [".agents/skills/a/SKILL.md"],
    });
    assert.deepEqual(yield* defaults.snapshot(second.snapshot), {
      globalDenied: [],
      projectDenied: [".agents/skills/a/SKILL.md"],
    });
  }).pipe(Effect.provide(layer)),
);
