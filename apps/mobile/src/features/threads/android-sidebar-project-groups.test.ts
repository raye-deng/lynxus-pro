import { describe, expect, it } from "vite-plus/test";
import type { ThreadListV2ListItem, ThreadListV2ThreadListItem } from "./threadListV2";
import { groupAndroidSidebarItems } from "./android-sidebar-project-groups";

const row = (key: string, pinned = false) =>
  ({
    type: "v2-thread",
    key,
    item: { pinned },
  }) as ThreadListV2ThreadListItem;
const shelf = {
  type: "v2-settled-shelf",
  key: "v2-settled-shelf",
  count: 1,
  expanded: true,
  disabled: false,
} as const;
const projectFor = (item: ThreadListV2ThreadListItem) => ({
  key: item.key[0]!,
  title: item.key[0]!,
});

describe("groupAndroidSidebarItems", () => {
  it("groups active rows by project while leaving pinned and settled rows in their shelves", () => {
    const input: ThreadListV2ListItem[] = [
      row("p1", true),
      row("a1"),
      row("b1"),
      row("a2"),
      { ...shelf, type: "v2-working-shelf", key: "v2-working-shelf" },
      row("a3"),
      shelf,
      row("b2"),
    ];
    const result = groupAndroidSidebarItems(input, projectFor, new Set());
    expect(result.items.map((item) => item.key)).toEqual([
      "v2-working-shelf",
      "a3",
      "p1",
      "android-project:a",
      "a1",
      "a2",
      "android-project:b",
      "b1",
      "v2-settled-shelf",
      "b2",
    ]);
    expect(result.neighbors.get("a1")).toEqual({ down: "a2" });
    expect(result.neighbors.get("a2")).toEqual({ up: "a1" });
    expect(result.neighbors.has("a3")).toBe(false);
    expect(result.neighbors.has("p1")).toBe(false);
    expect(result.neighbors.has("b2")).toBe(false);
  });

  it("keeps a collapsed project header and hides only that project's active rows", () => {
    const result = groupAndroidSidebarItems(
      [row("a1"), row("b1"), row("a2")],
      projectFor,
      new Set(["a"]),
    );
    expect(result.items.map((item) => item.key)).toEqual([
      "android-project:a",
      "android-project:b",
      "b1",
    ]);
    expect(result.items[0]).toMatchObject({ expanded: false });
  });
});
