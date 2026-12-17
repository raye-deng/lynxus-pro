import type { V2ConfigReadResponse } from "effect-codex-app-server/schema";
import * as Schema from "effect/Schema";

import { field } from "../unknownField.ts";

type Denial = { readonly path: string; readonly enabled: false };
type Plan =
  | { readonly kind: "inherit" }
  | { readonly kind: "unknown-baseline" }
  | { readonly kind: "override"; readonly config: { readonly "skills.config": Schema.Json } };

const parseRules = Schema.decodeUnknownOption(Schema.Array(Schema.Json));

/**
 * Codex combines startup flags and per-request overrides in one SessionFlags layer.
 * Setting "skills.config" in the request replaces that array. Keep the launch
 * flags intact; do not copy merged config or rules from unrelated file layers.
 * This is an input planner, not proof that resume applied the config.
 */
export function codexSessionSkillConfig(
  layers: V2ConfigReadResponse["layers"],
  denials: ReadonlyArray<Denial>,
): Plan {
  if (denials.length === 0) return { kind: "inherit" };
  if (layers == null) return { kind: "unknown-baseline" };
  const flags = layers.filter(({ name }) => name.type === "sessionFlags");
  if (flags.length > 1 || flags.some(({ disabledReason }) => disabledReason != null)) {
    return { kind: "unknown-baseline" };
  }
  const raw = field(field(flags[0]?.config, "skills"), "config");
  const inherited = parseRules(raw === undefined ? [] : raw);
  if (inherited._tag === "None") return { kind: "unknown-baseline" };
  const baseline = inherited.value;
  return {
    kind: "override",
    config: { "skills.config": [...baseline, ...denials] },
  };
}
