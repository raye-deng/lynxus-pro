import {
  workingShelfFirst,
  type ThreadListV2ListItem,
  type ThreadListV2ThreadListItem,
} from "./threadListV2";

export type AndroidProjectHeader = {
  readonly type: "android-project-header";
  readonly key: string;
  readonly projectKey: string;
  readonly title: string;
  readonly expanded: boolean;
};

type ListItem = ThreadListV2ListItem | { readonly type: "v2-show-more"; readonly key: string };

/** Group active sessions while leaving pinned, draft and lifecycle shelves in their existing order. */
export function groupAndroidSidebarItems<T extends ListItem>(
  items: readonly T[],
  projectFor: (item: ThreadListV2ThreadListItem) => {
    readonly key: string;
    readonly title: string;
  },
  collapsed: ReadonlySet<string>,
): {
  readonly items: ReadonlyArray<T | AndroidProjectHeader>;
  readonly neighbors: ReadonlyMap<string, { readonly up?: string; readonly down?: string }>;
} {
  const prefix: T[] = [];
  const suffix: T[] = [];
  const groups = new Map<string, { title: string; rows: T[] }>();
  let inShelf = false;
  for (const item of items) {
    if (
      item.type === "v2-working-shelf" ||
      item.type === "v2-snoozed-shelf" ||
      item.type === "v2-settled-shelf" ||
      item.type === "v2-show-more"
    )
      inShelf = true;
    if (item.type === "v2-thread" && !item.item.pinned && !inShelf) {
      const project = projectFor(item);
      let group = groups.get(project.key);
      if (!group) {
        group = { title: project.title, rows: [] };
        groups.set(project.key, group);
      }
      group.rows.push(item);
    } else if (inShelf) suffix.push(item);
    else prefix.push(item);
  }
  const result: Array<T | AndroidProjectHeader> = [...prefix];
  const neighbors = new Map<string, { up?: string; down?: string }>();
  for (const [projectKey, group] of groups) {
    const expanded = !collapsed.has(projectKey);
    result.push({
      type: "android-project-header",
      key: `android-project:${projectKey}`,
      projectKey,
      title: group.title,
      expanded,
    });
    for (const [index, row] of group.rows.entries()) {
      const previous = group.rows[index - 1];
      const next = group.rows[index + 1];
      neighbors.set(row.key, {
        ...(previous ? { up: previous.key } : {}),
        ...(next ? { down: next.key } : {}),
      });
      if (expanded) result.push(row);
    }
  }
  return { items: workingShelfFirst([...result, ...suffix]), neighbors };
}
