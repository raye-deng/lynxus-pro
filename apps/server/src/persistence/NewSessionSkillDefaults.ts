import type {
  ProjectId,
  ProviderInstanceId,
  SessionSkillDriver,
  ThreadId,
} from "@lynxus-pro/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";

type Scope = Readonly<{
  instanceId: ProviderInstanceId;
  driver: SessionSkillDriver;
  projectId: ProjectId | null;
}>;
type NewThreadScope = Readonly<{
  threadId: ThreadId;
  driver: SessionSkillDriver;
  instanceId: ProviderInstanceId;
  projectId: ProjectId;
}>;
type Defaults = Readonly<{ revision: number; deniedKeys: ReadonlyArray<string> }>;
type Snapshot = Readonly<{
  globalDenied: ReadonlyArray<string>;
  projectDenied: ReadonlyArray<string>;
}>;
type StoreError = SqlError | Schema.SchemaError;

const Keys = Schema.fromJsonString(Schema.Array(Schema.NonEmptyString));
const encodeKeys = Schema.encodeEffect(Keys);
const decodeKeys = Schema.decodeUnknownEffect(Keys);

export class NewSessionSkillDefaults extends Context.Service<
  NewSessionSkillDefaults,
  {
    readonly read: (scope: Scope) => Effect.Effect<Defaults, StoreError>;
    /** Host validates keys against scope's live catalog before accepting. */
    readonly write: (
      scope: Scope,
      revision: number,
      denied: ReadonlyArray<string>,
    ) => Effect.Effect<boolean, StoreError>;
    /** Call only when committing a new, non-imported app session, inside its transaction. */
    readonly capture: (scope: NewThreadScope) => Effect.Effect<void, StoreError>;
    /** Read only when starting the matching captured provider/project. Never fall back to current defaults. */
    readonly snapshot: (scope: NewThreadScope) => Effect.Effect<Snapshot | null, StoreError>;
  }
>()("lynxus-pro/persistence/NewSessionSkillDefaults") {}

export const layer = Layer.effect(
  NewSessionSkillDefaults,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return NewSessionSkillDefaults.of({
      read: Effect.fn("NewSessionSkillDefaults.read")(function* (scope) {
        const [row] = yield* sql<{ revision: number; json: string }>`
        SELECT revision, denied_keys_json AS json FROM new_session_skill_defaults
        WHERE instance_id = ${scope.instanceId} AND driver = ${scope.driver} AND project_id = ${scope.projectId ?? ""}
      `;
        return row
          ? { revision: row.revision, deniedKeys: yield* decodeKeys(row.json) }
          : { revision: 0, deniedKeys: [] };
      }),
      write: Effect.fn("NewSessionSkillDefaults.write")(function* (scope, revision, denied) {
        if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER)
          return false;
        const json = yield* encodeKeys([...new Set(denied)].sort());
        const project = scope.projectId ?? "";
        const rows =
          revision === 0
            ? yield* sql`
        INSERT INTO new_session_skill_defaults (instance_id, driver, project_id, revision, denied_keys_json)
        VALUES (${scope.instanceId}, ${scope.driver}, ${project}, 1, ${json})
        ON CONFLICT(instance_id, driver, project_id) DO NOTHING
        RETURNING revision
      `
            : yield* sql`
        UPDATE new_session_skill_defaults
        SET revision = revision + 1, denied_keys_json = ${json}
        WHERE instance_id = ${scope.instanceId} AND driver = ${scope.driver} AND project_id = ${project} AND revision = ${revision}
        RETURNING revision
      `;
        return rows.length === 1;
      }),
      capture: Effect.fn("NewSessionSkillDefaults.capture")(function* (scope) {
        yield* sql`
        INSERT INTO new_session_skill_snapshots
          (thread_id, instance_id, driver, project_id, global_denied_json, project_denied_json)
        VALUES (
          ${scope.threadId}, ${scope.instanceId}, ${scope.driver}, ${scope.projectId},
          COALESCE((SELECT denied_keys_json FROM new_session_skill_defaults
            WHERE instance_id = ${scope.instanceId} AND driver = ${scope.driver} AND project_id = ''), '[]'),
          COALESCE((SELECT denied_keys_json FROM new_session_skill_defaults
            WHERE instance_id = ${scope.instanceId} AND driver = ${scope.driver} AND project_id = ${scope.projectId}), '[]')
        )
        ON CONFLICT(thread_id) DO NOTHING
      `;
      }),
      snapshot: Effect.fn("NewSessionSkillDefaults.snapshot")(function* (scope) {
        const [row] = yield* sql<{ globalJson: string; projectJson: string }>`
        SELECT global_denied_json AS globalJson, project_denied_json AS projectJson
        FROM new_session_skill_snapshots WHERE thread_id = ${scope.threadId}
          AND instance_id = ${scope.instanceId} AND driver = ${scope.driver} AND project_id = ${scope.projectId}
      `;
        return row
          ? {
              globalDenied: yield* decodeKeys(row.globalJson),
              projectDenied: yield* decodeKeys(row.projectJson),
            }
          : null;
      }),
    });
  }),
);
