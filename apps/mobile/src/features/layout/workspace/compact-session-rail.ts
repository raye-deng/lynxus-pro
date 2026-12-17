export const COMPACT_SESSION_ROW_HEIGHT = 54;

type RailEntry = { readonly id: string; readonly recency: string | null | undefined };

// Recent first, with a deterministic tie-breaker so reorder does not change the scroll anchor.
export function orderCompactSessions<T extends RailEntry>(items: readonly T[]): readonly T[] {
  return [...items].sort(
    (a, b) => (b.recency ?? "").localeCompare(a.recency ?? "") || a.id.localeCompare(b.id),
  );
}

export function compactSessionAnchorIndex(
  items: readonly { readonly id: string }[],
  anchorId: string | null,
) {
  if (anchorId === null) return 0;
  return Math.max(
    0,
    items.findIndex((item) => item.id === anchorId),
  );
}
