import * as Effect from "effect/Effect";

type NativeState = "idle" | "active" | "notLoaded" | "systemError";
type SubscriptionState = "notLoaded" | "notSubscribed" | "unsubscribed";
type Blocker = "retained-work" | "thread-busy" | "close-unconfirmed" | "different-thread";
export type CodexSessionSkillReloadResult =
  | { readonly status: "reloaded" }
  | { readonly status: "pending"; readonly reason: Blocker };

/**
 * The host supplies an exclusive, per-thread apply operation and subscribes to
 * the close receipt before detaching. This helper cannot interrupt work, set
 * goals, archive conversations, or dispatch user messages.
 */
export const reloadCodexSessionSkills = Effect.fn("reloadCodexSessionSkills")(function* <E>(input: {
  readonly nativeThreadId: string;
  readonly retainedWork: Effect.Effect<boolean, E>;
  readonly readNativeState: Effect.Effect<NativeState, E>;
  readonly detachAndAwaitClose: Effect.Effect<
    { readonly status: SubscriptionState; readonly closed: boolean },
    E
  >;
  readonly resumeWithSkills: Effect.Effect<string, E>;
}) {
  const pending = (reason: Blocker): CodexSessionSkillReloadResult => ({
    status: "pending",
    reason,
  });
  if (yield* input.retainedWork) return pending("retained-work");
  const nativeState = yield* input.readNativeState;
  if (nativeState !== "idle" && nativeState !== "notLoaded") return pending("thread-busy");
  // Do not detach an already unloaded thread. For idle threads, success from
  // unsubscribe alone proves nothing about another subscription.
  if (nativeState === "idle") {
    const detached = yield* input.detachAndAwaitClose;
    if (detached.status !== "notLoaded" && !detached.closed) return pending("close-unconfirmed");
  }
  if (yield* input.retainedWork) return pending("retained-work");
  if ((yield* input.readNativeState) !== "notLoaded") return pending("close-unconfirmed");
  const resumed = yield* input.resumeWithSkills;
  if (resumed !== input.nativeThreadId) return pending("different-thread");
  return { status: "reloaded" } satisfies CodexSessionSkillReloadResult;
});
