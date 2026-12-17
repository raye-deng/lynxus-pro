// @effect-diagnostics nodeBuiltinImport:off - Exercises the synchronous startup path.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";
import { resolveDefaultLynxusProHome } from "./lynxusProHome.ts";

it("uses Lynxus Pro home on a fresh install and preserves an existing legacy home", () => {
  const home = mkdtempSync(join(tmpdir(), "lynxus-pro-home-"));
  const current = join(home, ".lynxus-pro");
  const legacy = join(home, ".t3");
  try {
    expect(resolveDefaultLynxusProHome(home)).toBe(current);
    mkdirSync(join(legacy, "userdata"), { recursive: true });
    expect(resolveDefaultLynxusProHome(home)).toBe(legacy);
    mkdirSync(current);
    expect(resolveDefaultLynxusProHome(home)).toBe(current);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
