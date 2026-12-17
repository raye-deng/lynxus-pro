import type { V2ConfigReadResponse } from "effect-codex-app-server/schema";
import { assert, describe, it } from "@effect/vitest";

import { codexSessionSkillConfig } from "./CodexSessionSkillConfig.ts";

type Layer = NonNullable<V2ConfigReadResponse["layers"]>[number];
const userRule = { name: "file-disabled", enabled: false };
const launchRule = { path: "/skills/launcher-disabled/SKILL.md", enabled: false };
const local = {
  path: "/project/.agents/skills/session-disabled/SKILL.md",
  enabled: false,
} as const;
const fileLayer: Layer = {
  name: { type: "user", file: "/fixture/.codex/config.toml" },
  config: { skills: { config: [userRule] } },
  version: "user-fixture",
};
const flagLayer: Layer = {
  name: { type: "sessionFlags" },
  config: {
    skills: { config: [launchRule] },
    mcp_servers: { fixture: { command: "must-not-copy" } },
  },
  version: "launch-fixture",
};

describe("Codex session skill flags", () => {
  it("keeps launcher denials, leaves user-file rules layered, and touches only the target session", () => {
    const layers = [fileLayer, flagLayer];
    assert.deepEqual(codexSessionSkillConfig(layers, [local]), {
      kind: "override",
      config: { "skills.config": [launchRule, local] },
    });
    // Session B and restoring A both use the original startup settings.
    assert.deepEqual(codexSessionSkillConfig(layers, []), { kind: "inherit" });
    assert.deepEqual(flagLayer.config, {
      skills: { config: [launchRule] },
      mcp_servers: { fixture: { command: "must-not-copy" } },
    });
  });

  it("adds a path denial when the complete layer list has no launcher rules", () => {
    assert.deepEqual(codexSessionSkillConfig([fileLayer], [local]), {
      kind: "override",
      config: { "skills.config": [local] },
    });
  });

  it("does not replace startup settings with incomplete or ambiguous layer data", () => {
    for (const layers of [
      undefined,
      null,
      [flagLayer, flagLayer],
      [{ ...flagLayer, disabledReason: "unavailable" }],
      [{ ...flagLayer, config: { skills: { config: { unsupported: true } } } }],
    ]) {
      assert.deepEqual(codexSessionSkillConfig(layers, [local]), { kind: "unknown-baseline" });
    }
  });
});
