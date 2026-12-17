import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const TelemetryOwnerSource = Schema.Literals(["connect", "device"]);
export type TelemetryOwnerSource = typeof TelemetryOwnerSource.Type;

export interface TelemetryOwner {
  readonly source: TelemetryOwnerSource;
  readonly ownerId: string;
}

// No filesystem, credential store, random installation ID, or account lookup is needed.
export const getTelemetryIdentity = Effect.succeed({ distinctId: null, installId: null });
export const getServerOwners = Effect.succeed<ReadonlyArray<TelemetryOwner>>([]);
