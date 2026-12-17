import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { FocusedDotMascotAvatar } from "./DotMascotAvatar";

type MotionInputs = {
  active?: (value: string) => void;
  reduce?: (value: boolean) => void;
  onMotionError?: () => void;
  onStillError?: () => void;
  focused: boolean;
};
const state = vi.hoisted((): MotionInputs => ({ focused: true }));
vi.mock("@react-navigation/native", () => ({ useIsFocused: () => state.focused }));
vi.mock("react-native", () => ({
  AccessibilityInfo: {
    addEventListener: (_event: string, listener: MotionInputs["reduce"]) => {
      state.reduce = listener;
      return { remove: () => delete state.reduce };
    },
    isReduceMotionEnabled: async () => false,
  },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: MotionInputs["active"]) => {
      state.active = listener;
      return { remove: () => delete state.active };
    },
  },
  Image: ({ source, onError }: { source: { uri: string }; onError: () => void }) => {
    state.onStillError = onError;
    return <span data-still={source.uri.split(";")[0]} />;
  },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("expo-image", () => ({
  Image: ({ source, onError }: { source: { uri: string }; onError: () => void }) => {
    state.onMotionError = onError;
    return <span data-motion={source.uri.split(";")[0]} />;
  },
}));

it("keeps motion in the focused foreground header and falls back to the still and existing avatar", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  function render() {
    root.render(<FocusedDotMascotAvatar fallback={<span data-fallback="" />} />);
  }
  const still = () => host.querySelector("[data-still]");
  const motion = () => host.querySelector("[data-motion]");
  await act(async () => render());
  expect(motion()?.getAttribute("data-motion")).toBe("data:image/webp");
  act(() => state.active?.("background"));
  expect(still()?.getAttribute("data-still")).toBe("data:image/png");
  act(() => state.active?.("active"));
  expect(motion()).not.toBeNull();
  state.focused = false;
  act(render);
  expect(motion()).toBeNull();
  state.focused = true;
  act(render);
  act(() => state.reduce?.(true));
  expect(motion()).toBeNull();
  act(() => state.reduce?.(false));
  expect(motion()).not.toBeNull();
  act(() => state.onMotionError?.());
  expect(still()).not.toBeNull();
  act(() => state.onStillError?.());
  expect(host.querySelector("[data-fallback]")).not.toBeNull();
});
