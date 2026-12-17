// @effect-diagnostics nodeBuiltinImport:off - Compare portable skill keys across OS path syntax using test fixtures.
import { assert, describe, it } from "@effect/vitest";
import { posix, win32 } from "node:path";
import { projectSkillKey, resolveCapturedSkillDenials } from "./NewSessionSkillPaths.ts";

describe("new session skill paths", () => {
  it("maps only project skill paths to the selected worktree", () => {
    const key = projectSkillKey(posix, "/projects/a", "/projects/a/.agents/skills/test/SKILL.md");
    assert.equal(key, ".agents/skills/test/SKILL.md");
    assert.deepEqual(
      resolveCapturedSkillDenials(posix, "/worktrees/a", {
        globalDenied: ["/home/agent/skills/test/SKILL.md"],
        projectDenied: [key!],
      }),
      [
        { path: "/home/agent/skills/test/SKILL.md", enabled: false },
        { path: "/worktrees/a/.agents/skills/test/SKILL.md", enabled: false },
      ],
    );
  });

  it("rejects outside project paths and malformed portable keys", () => {
    assert.isNull(projectSkillKey(posix, "/projects/a", "/projects/ab/skill"));
    assert.isNull(projectSkillKey(win32, "C:\\project", "D:\\project\\skill"));
    assert.deepEqual(
      resolveCapturedSkillDenials(posix, "/worktree", {
        globalDenied: ["relative"],
        projectDenied: ["", "../escape", "/absolute", "name/../skill", "name\\escape", "C:/escape"],
      }),
      [],
    );
  });

  it("stores portable project keys for Windows too", () => {
    assert.equal(projectSkillKey(win32, "C:\\project", "C:\\project\\skills\\test"), "skills/test");
    assert.deepEqual(
      resolveCapturedSkillDenials(win32, "C:\\worktree", {
        globalDenied: [],
        projectDenied: ["skills/test"],
      }),
      [{ path: "C:\\worktree\\skills\\test", enabled: false }],
    );
  });
});
