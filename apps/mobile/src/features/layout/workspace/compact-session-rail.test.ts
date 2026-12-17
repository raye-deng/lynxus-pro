import { describe, expect, it } from "vite-plus/test";
import {
  compactSessionAnchorIndex,
  COMPACT_SESSION_ROW_HEIGHT,
  orderCompactSessions,
} from "./compact-session-rail";

describe("compact session rail", () => {
  it("never drops completed sessions, even when more than 600 are loaded", () => {
    const sessions = Array.from({ length: 660 }, (_, index) => ({
      id: `session-${String(index).padStart(3, "0")}`,
      recency: new Date(1_700_000_000_000 + index * 1_000).toISOString(),
      status: index % 3 === 0 ? "settled" : "working",
    }));
    const ordered = orderCompactSessions(sessions);
    expect(ordered).toHaveLength(660);
    expect(ordered.filter((session) => session.status === "settled")).toHaveLength(220);
    expect(ordered[0]?.id).toBe("session-659");
    expect(sessions[0]?.id).toBe("session-000");
  });

  it("restores a stable scroll anchor after sorting and handles deleted entries", () => {
    const ordered = orderCompactSessions([
      { id: "b", recency: null },
      { id: "a", recency: null },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["a", "b"]);
    expect(compactSessionAnchorIndex(ordered, "b")).toBe(1);
    expect(compactSessionAnchorIndex(ordered, "deleted")).toBe(0);
    expect(COMPACT_SESSION_ROW_HEIGHT).toBeGreaterThanOrEqual(48);
  });
});
