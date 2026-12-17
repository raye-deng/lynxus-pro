const MAX_SCOPES = 12;

/** Inner and cover lists share identity and filters, not pixels or estimated row heights. */
export function androidSessionAnchorScope(
  environmentId: string | null,
  projectKeys: readonly string[],
  searchQuery: string,
) {
  return JSON.stringify([environmentId, [...projectKeys].sort(), searchQuery.trim()]);
}

export function createAndroidSessionAnchorCache() {
  const scopes = new Map<string, string>();
  return {
    read: (scope: string) => scopes.get(scope),
    remember(scope: string, key: string) {
      if (scopes.get(scope) === key) return;
      scopes.delete(scope);
      scopes.set(scope, key);
      if (scopes.size > MAX_SCOPES) {
        const oldest = scopes.keys().next().value;
        if (oldest !== undefined) scopes.delete(oldest);
      }
    },
  };
}

export const androidSessionAnchors = createAndroidSessionAnchorCache();

export function androidSessionInitialIndex(
  rows: readonly { readonly key: string }[],
  anchor: string | undefined,
) {
  return anchor === undefined ? 0 : Math.max(0, rows.findIndex((row) => row.key === anchor));
}
