// @effect-diagnostics nodeBuiltinImport:off
import { lstatSync } from "node:fs";
import { join } from "node:path";

function directoryOrLinkExists(path: string): boolean {
  try {
    const entry = lstatSync(path);
    return entry.isDirectory() || entry.isSymbolicLink();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function resolveDefaultLynxusProHome(home: string): string {
  const current = join(home, ".lynxus-pro");
  const legacy = join(home, ".t3");
  return !directoryOrLinkExists(current) && directoryOrLinkExists(legacy) ? legacy : current;
}
