import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { reloadCodexSessionSkills } from "./CodexSessionSkillReload.ts";

const stopped = { status: "pending", reason: "retained-work" };
const begin = (input: Partial<Parameters<typeof reloadCodexSessionSkills<never>>[0]> = {}) => {
  const history: string[] = [];
  let state: "idle" | "notLoaded" = "idle";
  const complete = Effect.runPromise(
    reloadCodexSessionSkills({
      nativeThreadId: "native-a",
      retainedWork: Effect.succeed(false),
      readNativeState: Effect.sync(() => {
        history.push(`read:${state}`);
        return state;
      }),
      detachAndAwaitClose: Effect.sync(() => {
        history.push("detach");
        state = "notLoaded";
        return { status: "unsubscribed", closed: true };
      }),
      resumeWithSkills: Effect.sync(() => {
        history.push("resume");
        return "native-a";
      }),
      ...input,
    }),
  );
  return { history, complete };
};

describe("Codex session skills runtime reload", () => {
  it("returns pending without touching a thread with retained work", async () => {
    const run = begin({ retainedWork: Effect.succeed(true) });
    expect(await run.complete).toEqual(stopped);
    expect(run.history).toEqual([]);
  });

  it("does not detach a natively active thread", async () => {
    const run = begin({ readNativeState: Effect.succeed("active") });
    expect(await run.complete).toEqual({ status: "pending", reason: "thread-busy" });
    expect(run.history).toEqual([]);
  });

  it.each(["unsubscribed", "notSubscribed"] as const)(
    "never resumes after %s without a close event",
    async (status) => {
      const run = begin({ detachAndAwaitClose: Effect.succeed({ status, closed: false }) });
      expect(await run.complete).toEqual({ status: "pending", reason: "close-unconfirmed" });
      expect(run.history).toEqual(["read:idle"]);
    },
  );

  it("does not resume when another reader has loaded the thread after the close", async () => {
    const run = begin({ readNativeState: Effect.succeed("idle") });
    expect(await run.complete).toEqual({ status: "pending", reason: "close-unconfirmed" });
    expect(run.history).toEqual(["detach"]);
  });

  it("resumes the same native ID only after a confirmed unload", async () => {
    const run = begin();
    expect(await run.complete).toEqual({ status: "reloaded" });
    expect(run.history).toEqual(["read:idle", "detach", "read:notLoaded", "resume"]);
  });

  it("does not treat a different native ID as a successful switch", async () => {
    const run = begin({ resumeWithSkills: Effect.succeed("native-b") });
    expect(await run.complete).toEqual({ status: "pending", reason: "different-thread" });
  });
});
