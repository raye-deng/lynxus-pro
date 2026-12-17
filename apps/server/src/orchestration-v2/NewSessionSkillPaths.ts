import type * as Path from "effect/Path";

type PathOps = Pick<Path.Path, "relative" | "resolve" | "isAbsolute" | "sep">;

/** A project setting is a portable path below the known project root, never another project's absolute path. */
export function projectSkillKey(path: PathOps, projectRoot: string, listedSkillPath: string) {
  if (!path.isAbsolute(projectRoot) || !path.isAbsolute(listedSkillPath)) return null;
  const relative = path.relative(projectRoot, listedSkillPath);
  if (path.isAbsolute(relative)) return null;
  const parts = relative.split(path.sep);
  return validProjectParts(parts) ? parts.join("/") : null;
}

function validProjectParts(parts: ReadonlyArray<string>) {
  return (
    parts.length > 0 &&
    parts.every((part) => part !== "" && part !== "." && part !== ".." && !/[:\\\x00]/u.test(part))
  );
}

/** Evaluate the immutable session snapshot against its current runtime path, not the settings page's tree. */
export function resolveCapturedSkillDenials(
  path: PathOps,
  runtimeCwd: string,
  snapshot: {
    readonly globalDenied: ReadonlyArray<string>;
    readonly projectDenied: ReadonlyArray<string>;
  },
) {
  if (!path.isAbsolute(runtimeCwd)) return [];
  const global = snapshot.globalDenied.filter(
    (key) => path.isAbsolute(key) && !key.includes("\x00"),
  );
  const project = snapshot.projectDenied.flatMap((key) => {
    const parts = key.split("/");
    if (!validProjectParts(parts)) return [];
    const resolved = path.resolve(runtimeCwd, ...parts);
    return projectSkillKey(path, runtimeCwd, resolved) === key ? [resolved] : [];
  });
  return [...new Set([...global, ...project])].sort().map((path) => ({
    path,
    enabled: false as const,
  }));
}
