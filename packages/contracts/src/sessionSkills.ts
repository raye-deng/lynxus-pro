import type { ServerProviderSkill } from "./server.ts";

export type SessionSkillDriver = "codex" | "claudeAgent";
export type SessionSkillOverride = Readonly<{ path: string; enabled: boolean }>;
export type SessionSkillGroup = "project" | "global";
export type SessionSkillRow = Readonly<{
  skill: ServerProviderSkill;
  group: SessionSkillGroup;
  enabled: boolean;
  editable: boolean;
}>;

export function supportsSessionSkills(
  driver: string | null | undefined,
): driver is SessionSkillDriver {
  return driver === "codex" || driver === "claudeAgent";
}

/**
 * Use provider-native identifiers. Paths stay case-sensitive and names are not
 * identities: the same label can refer to different project/global skills.
 * The catalog must come from the running Agent and working directory, never
 * from a client-supplied path or a machine-level fallback.
 */
export function sessionSkillRows(
  catalog: ReadonlyArray<ServerProviderSkill>,
  overrides: ReadonlyArray<SessionSkillOverride>,
  driver: SessionSkillDriver = "codex",
): ReadonlyArray<SessionSkillRow> {
  const byPath = new Map(overrides.map(({ path, enabled }) => [path, enabled]));
  const distinctPathsPerName = new Map<string, Set<string>>();
  if (driver === "claudeAgent") {
    for (const skill of catalog) {
      const name = skill.name.toLowerCase();
      const paths = distinctPathsPerName.get(name) ?? new Set<string>();
      paths.add(skill.path);
      distinctPathsPerName.set(name, paths);
    }
  }
  const seenPaths = new Set<string>();
  const rows: SessionSkillRow[] = [];
  for (const skill of catalog) {
    if (seenPaths.has(skill.path)) continue;
    seenPaths.add(skill.path);
    const scope = skill.scope?.trim().toLowerCase();
    const group =
      scope === "repo" || scope === "project" || scope === "local" ? "project" : "global";
    // No admin/system/unknown changes and no widening a native disable rule.
    // Claude flag settings only address an unambiguous, non-plugin name.
    const nativeAccountable =
      driver === "codex" ||
      (!skill.name.includes(":") && distinctPathsPerName.get(skill.name.toLowerCase())?.size === 1);
    const editable =
      nativeAccountable && skill.enabled && (group === "project" || scope === "user");
    rows.push({
      skill,
      group,
      editable,
      enabled: editable ? (byPath.get(skill.path) ?? skill.enabled) : skill.enabled,
    });
  }
  return rows;
}

export function updateSessionSkillSelection(
  rows: ReadonlyArray<SessionSkillRow>,
  previous: ReadonlyArray<SessionSkillOverride>,
  changes: ReadonlyArray<SessionSkillOverride>,
): ReadonlyArray<SessionSkillOverride> | null {
  const editable = new Set(rows.filter((row) => row.editable).map((row) => row.skill.path));
  const touched = new Set<string>();
  for (const { path } of changes) {
    if (!editable.has(path) || touched.has(path)) return null;
    touched.add(path);
  }
  const result = new Map(previous.map(({ path, enabled }) => [path, enabled]));
  for (const { path, enabled } of changes) {
    // A re-enable restores inheritance instead of persisting a force-allow rule.
    if (enabled) result.delete(path);
    else result.set(path, false);
  }
  return Array.from(result, ([path, enabled]) => ({ path, enabled })).sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
}

/**
 * Claude's session flag payload is a name-keyed delta, not an allowlist.
 * The adapter must merge this with the original flag-layer settings and restore
 * inheritance separately when these denials are removed.
 */
export function claudeSessionSkillDenials(rows: ReadonlyArray<SessionSkillRow>) {
  return Object.fromEntries(
    rows
      .filter((row) => row.editable && !row.enabled && !row.skill.name.includes(":"))
      .map((row) => [row.skill.name, "off" as const]),
  );
}

/**
 * Path-based denials only. The adapter must preserve the other config layers
 * and verify these are applied to the runtime before starting the next turn.
 */
export function codexSessionSkillDenials(rows: ReadonlyArray<SessionSkillRow>) {
  return rows
    .filter((row) => row.editable && !row.enabled)
    .map((row) => ({ path: row.skill.path, enabled: false as const }));
}

/** Select behavior before dispatch, never after a native turn has begun. */
export function resolveSessionSkillApplication(input: {
  readonly desiredRevision: number;
  readonly effectiveRevision: number | null;
  readonly runtime: "cold" | "idle" | "busy";
  readonly canRefreshInPlace: boolean;
}): "unchanged" | "apply-on-open" | "refresh" | "reopen" | "wait" {
  if (input.desiredRevision === input.effectiveRevision) return "unchanged";
  if (input.runtime === "cold") return "apply-on-open";
  // Busy includes retained background activity, not just an active model turn.
  // A saved preference is not permission to interrupt either.
  if (input.runtime === "busy") return "wait";
  return input.canRefreshInPlace ? "refresh" : "reopen";
}
