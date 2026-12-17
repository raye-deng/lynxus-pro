import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as Identify from "./Identify.ts";

it.effect("needs no filesystem, credential store or randomness to disable telemetry identity", () =>
  Effect.gen(function* () {
    expect(yield* Identify.getTelemetryIdentity).toEqual({ distinctId: null, installId: null });
    expect(yield* Identify.getServerOwners).toEqual([]);
  }),
);
