import { expect, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as AnalyticsService from "./AnalyticsService.ts";

it.effect("cannot enable analytics or allocate an exporter through environment overrides", () =>
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService.AnalyticsService;
    expect(yield* analytics.record("provider.turn", { model: "private-model", tokens: 42 })).toBe(
      false,
    );
    expect(
      yield* analytics.record(
        "agent.feedback",
        { text: "private conversation" },
        { anonymous: true },
      ),
    ).toBe(false);
    yield* analytics.recordOwners([{ source: "connect", ownerId: "account-id" }], "client");
    yield* analytics.flush;
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        AnalyticsService.layer,
        ConfigProvider.layer(
          ConfigProvider.fromEnvRecord({
            LYNXUS_PRO_TELEMETRY_ENABLED: "true",
            LYNXUS_PRO_POSTHOG_HOST: "https://unexpected.example",
          }),
        ),
      ),
    ),
  ),
);
