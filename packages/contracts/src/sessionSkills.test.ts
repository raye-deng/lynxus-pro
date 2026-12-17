import { describe, expect, it } from "vitest";

import {
  claudeSessionSkillDenials,
  codexSessionSkillDenials,
  resolveSessionSkillApplication,
  sessionSkillRows,
  supportsSessionSkills,
  updateSessionSkillSelection,
} from "./sessionSkills.ts";

const project = {
  name: "review",
  path: "/repo/.agents/skills/review/SKILL.md",
  scope: "repo",
  enabled: true,
};
const global = {
  name: "review",
  path: "/home/.agents/skills/review/SKILL.md",
  scope: "user",
  enabled: true,
};
const managed = { name: "managed", path: "/managed/SKILL.md", scope: "admin", enabled: true };
const disabled = {
  name: "disabled",
  path: "/home/disabled/SKILL.md",
  scope: "user",
  enabled: false,
};

describe("session skills", () => {
  it("matches the actual driver, not the model label or another Agent", () => {
    expect(
      ["codex", "claudeAgent", "cursor", "slackDot", "Claude", undefined].map(
        supportsSessionSkills,
      ),
    ).toEqual([true, true, false, false, false, false]);
  });

  it("keeps homonyms separate and separates project and global origin", () => {
    const rows = sessionSkillRows(
      [project, global, project],
      [{ path: project.path, enabled: false }],
    );
    expect(rows.map(({ group, enabled }) => [group, enabled])).toEqual([
      ["project", false],
      ["global", true],
    ]);
    expect(sessionSkillRows([project, global], []).every((row) => row.enabled)).toBe(true);
  });

  it("supports bulk disable and restores inherited state when re-enabled", () => {
    const rows = sessionSkillRows([project, global], []);
    const changes = updateSessionSkillSelection(
      rows,
      [],
      [
        { path: project.path, enabled: false },
        { path: global.path, enabled: false },
      ],
    );
    expect(changes).toHaveLength(2);
    expect(
      updateSessionSkillSelection(rows, changes!, [{ path: project.path, enabled: true }]),
    ).toEqual([{ path: global.path, enabled: false }]);
  });

  it("rejects entire batches with stale, managed, disabled or repeated targets", () => {
    const rows = sessionSkillRows([project, managed, disabled], []);
    for (const path of ["/arbitrary/SKILL.md", managed.path, disabled.path, project.path]) {
      expect(
        updateSessionSkillSelection(
          rows,
          [],
          [
            { path: project.path, enabled: false },
            { path, enabled: true },
          ],
        ),
      ).toBeNull();
    }
    expect(rows[1]?.editable).toBe(false);
    expect(rows[2]?.enabled).toBe(false);
  });
});

describe("native runtime inputs", () => {
  it("uses Codex paths rather than disabling every skill of the same name", () => {
    expect(
      codexSessionSkillDenials(
        sessionSkillRows([project, global, disabled], [{ path: project.path, enabled: false }]),
      ),
    ).toEqual([{ path: project.path, enabled: false }]);
  });

  it("keeps Claude plugin and ambiguous selectors read-only", () => {
    const plugin = { ...global, name: "example:review", path: "/plugin/review/SKILL.md" };
    const rows = sessionSkillRows([project, global, plugin], [], "claudeAgent");
    expect(rows.map(({ enabled, editable }) => [enabled, editable])).toEqual([
      [true, false],
      [true, false],
      [true, false],
    ]);
    expect(
      updateSessionSkillSelection(rows, [], [{ path: plugin.path, enabled: false }]),
    ).toBeNull();
  });

  it("only includes explicit Claude denials, leaving unrelated skills inherited", () => {
    const first = { ...project, name: "project-review" };
    const skills = [first, global, disabled];
    expect(claudeSessionSkillDenials(sessionSkillRows(skills, [], "claudeAgent"))).toEqual({});
    expect(
      claudeSessionSkillDenials(
        sessionSkillRows(skills, [{ path: first.path, enabled: false }], "claudeAgent"),
      ),
    ).toEqual({ "project-review": "off" });
  });
});

describe("skill revisions", () => {
  const diff = { desiredRevision: 2, effectiveRevision: 1, canRefreshInPlace: false } as const;
  it("does not treat a queued change as effective while work is in flight", () => {
    expect(resolveSessionSkillApplication({ ...diff, runtime: "busy" })).toBe("wait");
    expect(
      resolveSessionSkillApplication({ ...diff, runtime: "busy", canRefreshInPlace: true }),
    ).toBe("wait");
  });

  it("chooses a verified native reload or a safe idle reopen before dispatch", () => {
    expect(resolveSessionSkillApplication({ ...diff, runtime: "idle" })).toBe("reopen");
    expect(
      resolveSessionSkillApplication({ ...diff, runtime: "idle", canRefreshInPlace: true }),
    ).toBe("refresh");
    expect(
      resolveSessionSkillApplication({ ...diff, runtime: "cold", effectiveRevision: null }),
    ).toBe("apply-on-open");
    expect(resolveSessionSkillApplication({ ...diff, runtime: "idle", effectiveRevision: 2 })).toBe(
      "unchanged",
    );
  });
});
