import * as Schema from "effect/Schema";
import { ProjectId } from "./baseSchemas.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

const Scope = {
  instanceId: ProviderInstanceId,
  /** Null targets only the selected provider's user/global catalog. */
  projectId: Schema.NullOr(ProjectId),
};

const SkillId = Schema.String.check(Schema.isMinLength(64), Schema.isMaxLength(64));
const Revision = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThan(Number.MAX_SAFE_INTEGER),
);
export const NewSessionSkillsListInput = Schema.Struct(Scope);
export type NewSessionSkillsListInput = typeof NewSessionSkillsListInput.Type;
export const NewSessionSkillsSetInput = Schema.Struct({
  ...Scope,
  scopeKey: SkillId,
  expectedRevision: Revision,
  changes: Schema.Array(Schema.Struct({ id: SkillId, enabled: Schema.Boolean })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(200),
  ),
});
export type NewSessionSkillsSetInput = typeof NewSessionSkillsSetInput.Type;
const Panel = Schema.Struct({
  scopeKey: SkillId,
  revision: Revision,
  driver: Schema.Literals(["codex", "claudeAgent"]),
  rows: Schema.Array(
    Schema.Struct({
      id: SkillId,
      label: Schema.String,
      description: Schema.optionalKey(Schema.String),
      editable: Schema.Boolean,
      enabled: Schema.Boolean,
    }),
  ),
});
export const NewSessionSkillsListResult = Schema.Union([
  Schema.Struct({ status: Schema.Literal("ready"), panel: Panel }),
  Schema.Struct({ status: Schema.Literals(["unavailable", "unsupported"]) }),
]);
export const NewSessionSkillsSetResult = Schema.Union([
  Schema.Struct({ status: Schema.Literal("saved") }),
  Schema.Struct({
    status: Schema.Literals(["conflict", "invalid-selection", "unavailable", "unsupported"]),
  }),
]);
export type NewSessionSkillsListResult = typeof NewSessionSkillsListResult.Type;
export type NewSessionSkillsSetResult = typeof NewSessionSkillsSetResult.Type;
