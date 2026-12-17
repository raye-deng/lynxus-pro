import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** New-session defaults and immutable snapshots, not per-thread editable settings. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE new_session_skill_defaults (
      instance_id TEXT NOT NULL,
      driver TEXT NOT NULL CHECK (driver IN ('codex', 'claudeAgent')),
      project_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision > 0),
      denied_keys_json TEXT NOT NULL,
      PRIMARY KEY (instance_id, driver, project_id)
    )
  `;
  // Independent of the rebuildable thread projection. An absent row means
  // no override; do not backfill existing sessions or import remote history.
  yield* sql`
    CREATE TABLE new_session_skill_snapshots (
      thread_id TEXT PRIMARY KEY NOT NULL,
      instance_id TEXT NOT NULL,
      driver TEXT NOT NULL CHECK (driver IN ('codex', 'claudeAgent')),
      project_id TEXT NOT NULL,
      global_denied_json TEXT NOT NULL,
      project_denied_json TEXT NOT NULL
    )
  `;
});
