import { assert, describe, it } from "@effect/vitest";

import { autoGoalCommands, type AutoGoalRecords } from "./AutoGoalReactor.ts";
import { autoGoalRefusal } from "../mcp/toolkits/goal/handlers.ts";

const goal = { objective: "ship it", status: "active", checks: 0, managed: true };
const run = (status: string, ordinal = 1) => ({
  id: `run-${ordinal}`,
  ordinal,
  status,
  userMessageId: "message-1",
});

const records = (overrides: Record<string, unknown> = {}) =>
  ({
    thread: {
      id: "thread-1",
      autoGoal: goal,
      interactionMode: "default",
      activeProviderThreadId: "provider-thread-1",
      lineage: { relationshipToParent: "root" },
      delegatedFrom: null,
      archivedAt: null,
      deletedAt: null,
      settledOverride: null,
    },
    runs: [run("completed")],
    messages: [{ id: "message-1", createdBy: "user", creationSource: "web", text: "do it" }],
    runtimeRequests: [],
    subagents: [],
    providerThreads: [{ id: "provider-thread-1", driver: "claudeAgent", goal: null }],
    ...overrides,
  }) as unknown as AutoGoalRecords;

const settled = (status: string, input = records({ runs: [run(status)] }), enabled = true) =>
  autoGoalCommands({ type: "run.updated", payload: run(status) } as never, input, enabled);

describe("autoGoalCommands", () => {
  it("continues an active goal after a completed turn", () => {
    assert.deepEqual(
      settled("completed").map((command) => command.type),
      ["thread.metadata.update", "message.dispatch"],
    );
  });

  it("pauses at the continuation limit and when the turn is stopped", () => {
    const spent = records({ thread: { ...records().thread, autoGoal: { ...goal, checks: 12 } } });
    for (const commands of [settled("completed", spent), settled("interrupted")]) {
      assert.lengthOf(commands, 1);
      assert.propertyVal((commands[0] as { autoGoal: object }).autoGoal, "status", "paused");
    }
  });

  it("waits when turned off, queued, or asked a question", () => {
    assert.lengthOf(settled("completed", records(), false), 0);
    assert.lengthOf(
      settled("completed", records({ runs: [run("completed"), run("queued", 2)] })),
      0,
    );
    assert.lengthOf(settled("completed", records({ runtimeRequests: [{ status: "pending" }] })), 0);
  });

  it("clears on /goal clear from the user", () => {
    const commands = autoGoalCommands(
      { type: "run.created", payload: run("queued") } as never,
      records({ messages: [{ id: "message-1", createdBy: "user", text: "/goal clear" }] }),
      true,
    );
    assert.propertyVal(commands[0], "autoGoal", null);
  });
});

describe("autoGoalRefusal", () => {
  const fresh = (overrides: Record<string, unknown> = {}) =>
    records({
      thread: { ...records().thread, autoGoal: null },
      runs: [run("running")],
      ...overrides,
    });

  it("allows a direct user task and refuses plan mode, Codex, and agent messages", () => {
    assert.isNull(autoGoalRefusal(fresh()));
    assert.isString(
      autoGoalRefusal(
        fresh({ thread: { ...records().thread, autoGoal: null, interactionMode: "plan" } }),
      ),
    );
    assert.isString(
      autoGoalRefusal(fresh({ providerThreads: [{ id: "provider-thread-1", driver: "codex" }] })),
    );
    assert.isString(
      autoGoalRefusal(
        fresh({ messages: [{ id: "message-1", createdBy: "agent", creationSource: "server" }] }),
      ),
    );
  });
});
