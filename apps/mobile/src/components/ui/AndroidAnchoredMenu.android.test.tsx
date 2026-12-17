import { act, createContext, useLayoutEffect, useState, type ReactNode, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

vi.mock("react-native", () => {
  const measurement = {
    measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
      callback(0, 0, 360, 660),
  };
  function useMeasure(ref: Ref<typeof measurement> | undefined) {
    useLayoutEffect(() => {
      if (typeof ref === "function") ref(measurement);
      else if (ref) ref.current = measurement;
    }, [ref]);
  }
  return {
    View: (props: {
      readonly children?: ReactNode;
      readonly importantForAccessibility?: string;
      readonly accessibilityElementsHidden?: boolean;
      readonly onLayout?: () => void;
      readonly ref?: Ref<typeof measurement>;
    }) => {
      useMeasure(props.ref);
      useLayoutEffect(() => {
        props.onLayout?.();
      }, []); // Simulate the native overlay's initial measure only.
      return (
        <div
          data-important={props.importantForAccessibility}
          data-hidden={props.accessibilityElementsHidden ? "true" : undefined}
        >
          {props.children}
        </div>
      );
    },
    Pressable: (props: {
      readonly children?: ReactNode;
      readonly accessibilityRole?: string;
      readonly accessibilityLabel?: string;
      readonly accessibilityState?: { readonly selected?: boolean; readonly disabled?: boolean };
      readonly hitSlop?: number;
      readonly accessible?: boolean;
      readonly onPress?: () => void;
      readonly ref?: Ref<typeof measurement>;
    }) => {
      useMeasure(props.ref);
      return (
        <button
          type="button"
          data-role={props.accessibilityRole}
          data-label={props.accessibilityLabel}
          data-selected={props.accessibilityState?.selected ? "true" : undefined}
          data-hitslop={props.hitSlop !== undefined ? String(props.hitSlop) : undefined}
          data-backdrop={props.accessible === false && props.onPress ? "true" : undefined}
          onClick={props.onPress}
        >
          {props.children}
        </button>
      );
    },
    ScrollView: (props: { readonly children?: ReactNode }) => <div>{props.children}</div>,
  };
});
vi.mock("react-native-keyboard-controller", () => ({
  useKeyboardState: () => false,
}));
vi.mock("../../lib/backHandler", () => ({
  useHardwareBack: () => {},
}));
vi.mock("../../native/window-hinge-context", () => ({
  WindowHingeContext: createContext(null),
}));
vi.mock("./OverlayPortal", () => ({
  OverlayPortal: (props: { readonly children?: ReactNode }) => <>{props.children}</>,
}));
vi.mock("./useAndroidControlSizing", () => ({
  useAndroidControlSizing: () => ({ scale: 1, menuWidth: 200, menuItemHeight: 48 }),
}));
vi.mock("./MenuPopup", () => ({
  MenuPopup: ({ actions, onPress }: import("./MenuPopup").MenuPopupProps) => (
    <div data-menu="">
      {actions.map((action) => (
        <button
          key={action.id}
          data-action={action.id}
          data-state={action.state}
          onClick={() => onPress(action)}
        >
          {action.title}
        </button>
      ))}
    </div>
  ),
}));

import { Pressable, View } from "react-native";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
});

it("lifts trigger accessibility props onto the single outer button and hides inner trigger descendants", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);

  act(() =>
    root.render(
      <AndroidAnchoredMenu actions={[{ id: "open", title: "Open" }]} title="Fallback">
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter by state"
            accessibilityState={{ selected: true }}
          >
            <span>Open</span>
          </Pressable>
        </View>
      </AndroidAnchoredMenu>,
    ),
  );

  const outer = container.firstElementChild as HTMLElement | null;
  expect(outer?.getAttribute("data-role")).toBe("button");
  expect(outer?.getAttribute("data-label")).toBe("Filter by state");
  expect(outer?.getAttribute("data-selected")).toBe("true");
  const innerHidden = outer?.firstElementChild as HTMLElement | null;
  expect(innerHidden?.getAttribute("data-important")).toBe("no-hide-descendants");
  expect(innerHidden?.getAttribute("data-hidden")).toBe("true");
  const innerButton = innerHidden?.querySelector("button");
  expect(innerButton?.getAttribute("data-role")).toBeNull();
  expect(innerButton?.getAttribute("data-label")).toBeNull();
});

it("resolves missing accessibility fields past hitSlop wrappers and across sibling child arrays", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);

  act(() =>
    root.render(
      <AndroidAnchoredMenu actions={[{ id: "open", title: "Open" }]}>
        <View hitSlop={8}>
          <span>Icon</span>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter by state"
            accessibilityState={{ selected: true }}
          >
            <span>Open</span>
          </Pressable>
        </View>
      </AndroidAnchoredMenu>,
    ),
  );

  const outer = container.firstElementChild as HTMLElement | null;
  expect(outer?.getAttribute("data-label")).toBe("Filter by state");
  expect(outer?.getAttribute("data-selected")).toBe("true");
  expect(outer?.getAttribute("data-hitslop")).toBe("8");
  const innerButton = outer?.firstElementChild?.querySelector("button");
  expect(innerButton?.getAttribute("data-role")).toBeNull();
  expect(innerButton?.getAttribute("data-label")).toBeNull();
});

it("keeps project picks open with fresh checkmarks until the outside backdrop is tapped", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  const click = (selector: string) => {
    const button = container.querySelector<HTMLButtonElement>(selector);
    expect(button).not.toBeNull();
    act(() => button?.click());
  };

  function Filter() {
    const [selected, setSelected] = useState<string[]>([]);
    return (
      <AndroidAnchoredMenu
        title="Filter"
        actions={[
          {
            id: "projects",
            title: "Projects",
            subactions: ["Alpha", "Beta"].map((id) => ({
              id,
              title: id,
              state: selected.includes(id) ? "on" : "off",
              attributes: { keepsMenuPresented: true },
            })),
          },
          { id: "environment", title: "Environment" },
        ]}
        onPressAction={({ nativeEvent: { event } }) =>
          setSelected((current) =>
            current.includes(event) ? current.filter((id) => id !== event) : [...current, event],
          )
        }
      >
        <span>Filter</span>
      </AndroidAnchoredMenu>
    );
  }
  act(() => root.render(<Filter />));
  click('[data-label="Filter"]');
  click('[data-action="projects"]');
  click('[data-action="Alpha"]');
  expect(container.querySelector('[data-action="Alpha"]')?.getAttribute("data-state")).toBe("on");
  click('[data-action="Beta"]');
  expect(container.querySelector('[data-action="Beta"]')?.getAttribute("data-state")).toBe("on");
  click('[data-action="Alpha"]');
  expect(container.querySelector('[data-action="Alpha"]')?.getAttribute("data-state")).toBe("off");
  expect(container.querySelector('[data-action="Beta"]')?.getAttribute("data-state")).toBe("on");
  click('[data-backdrop="true"]');
  expect(container.querySelector("[data-menu]")).toBeNull();

  click('[data-label="Filter"]');
  click('[data-action="environment"]');
  expect(container.querySelector("[data-menu]")).toBeNull();
});
