import type { EnvironmentId } from "@lynxus-pro/contracts";
import { expect, it } from "vite-plus/test";

import { menuActionsFromAppBarItems } from "../../components/ui/menuActionItems";
import type { WorkspaceEnvironment } from "../../state/workspaceModel";
import { homeListFilterEnvironments } from "./home-list-filter-menu";

function environment(
  environmentId: string,
  environmentLabel: string,
  isEnabled: boolean,
): WorkspaceEnvironment {
  return {
    environmentId: environmentId as EnvironmentId,
    environmentLabel,
    displayUrl: "",
    isRelayManaged: false,
    isEnabled,
    connectionState: isEnabled ? "connected" : "available",
    connectionError: null,
    connectionErrorTraceId: null,
  };
}

it("offers only switched-on environments, sorted by label", () => {
  expect(
    homeListFilterEnvironments([
      environment("env-studio", "Studio", true),
      environment("env-laptop", "Laptop", false),
      environment("env-desk", "Desk", true),
    ]),
  ).toEqual([
    { environmentId: "env-desk", label: "Desk", connectionState: "connected" },
    { environmentId: "env-studio", label: "Studio", connectionState: "connected" },
  ]);
});

it("keeps several projects selected and toggles them independently", async () => {
  const { buildHomeListFilterMenuItems } = await import("./home-list-filter-menu");
  const changes: ReadonlyArray<string>[] = [];
  const items = buildHomeListFilterMenuItems({
    environments: [],
    projects: [
      { key: "a", label: "A" },
      { key: "b", label: "B" },
      { key: "c", label: "C" },
    ],
    selectedEnvironmentId: null,
    selectedProjectKeys: ["a", "b"],
    onEnvironmentChange: () => undefined,
    onProjectChange: (keys) => changes.push(keys),
  });
  const project = items.find((item) => item.id === "project")!;
  expect("items" in project).toBe(true);
  if (!("items" in project)) return;
  const a = project.items.find((item) => item.id === "project:a")!;
  const c = project.items.find((item) => item.id === "project:c")!;
  const all = project.items.find((item) => item.id === "project:all")!;
  if ("onPress" in a && "onPress" in c && "onPress" in all) {
    expect(a.selected).toBe(true);
    a.onPress();
    c.onPress();
    all.onPress();
  }
  expect(changes).toEqual([["b"], ["a", "b", "c"], []]);
  const nativeItems = menuActionsFromAppBarItems(items);
  expect(
    nativeItems
      .find((item) => item.id === "project")
      ?.subactions?.every((item) => item.attributes?.keepsMenuPresented === true),
  ).toBe(true);
  expect(
    nativeItems
      .find((item) => item.id === "environment")
      ?.subactions?.some((item) => item.attributes?.keepsMenuPresented === true),
  ).toBe(false);
});
