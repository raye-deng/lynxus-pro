import { resolveDefaultLynxusProHome } from "@lynxus-pro/shared/lynxusProHome";
import * as Option from "effect/Option";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(lynxusProHome: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(lynxusProHome)) {
    return Option.none();
  }
  const trimmed = lynxusProHome.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

export function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly lynxusProHome: Option.Option<string>;
}): string {
  return Option.getOrElse(normalizeConfiguredBaseDir(input.lynxusProHome), () =>
    resolveDefaultLynxusProHome(input.homeDirectory),
  );
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly lynxusProHome: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.lynxusProHome));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
