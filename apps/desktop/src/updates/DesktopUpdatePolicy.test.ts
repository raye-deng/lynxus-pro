import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as DesktopUpdatePolicy from "./DesktopUpdatePolicy.ts";

it.effect("never enables an upstream update feed in the private build", () =>
  Effect.gen(function* () {
    const policy = yield* DesktopUpdatePolicy.DesktopUpdatePolicy;
    expect(policy.mode).toBe("off");
    expect(policy.feedUrl).toBeUndefined();
    expect(policy.allowNightly).toBe(false);
  }).pipe(Effect.provide(DesktopUpdatePolicy.layer)),
);
