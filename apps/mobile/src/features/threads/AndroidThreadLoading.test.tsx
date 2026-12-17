import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import {
  AndroidHistoryLoading,
  AndroidThreadLoading,
  AndroidThreadLoadingHost,
} from "./AndroidThreadLoading";

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: ({ children, testID }: { children: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {} },
}));
vi.mock("../../components/BrandMark", () => ({ BrandMark: () => null }));
vi.mock("../../components/ui/AppActivityIndicator", () => ({ AppActivityIndicator: () => null }));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("../settings/appearance/AppearancePreferencesProvider", () => ({
  useAppearancePreferences: () => ({ themeVariables: { "--color-primary": "#000" } }),
}));

it("keeps one loader during navigation handoff, then reveals loaded history without any list-ready event", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const update = (
    phase: "opening" | "loading" | "ready" | "unavailable",
    rows: readonly string[] = [],
  ) =>
    act(() =>
      root.render(
        <AndroidThreadLoadingHost>
          {phase === "opening" ? (
            <AndroidThreadLoading />
          ) : (
            <>
              <ul>
                {rows.map((row) => (
                  <li key={row}>{row}</li>
                ))}
              </ul>
              <AndroidHistoryLoading
                history={phase}
                hasRows={rows.length !== 0}
                hasWorktreeSetup={false}
                top={0}
                left={0}
                right={0}
              />
            </>
          )}
        </AndroidThreadLoadingHost>,
      ),
    );
  const spinner = () => host.querySelectorAll('[data-testid="android-thread-detail-loading"]');
  await update("opening");
  expect(spinner()).toHaveLength(1);
  await update("loading");
  expect(spinner()).toHaveLength(1);
  // Cached and optimistic rows must be visible even if the server is still syncing.
  await update("loading", ["cached message"]);
  expect(spinner()).toHaveLength(0);
  expect(host.querySelector("li")?.textContent).toBe("cached message");
  await update("ready", ["first", "latest"]);
  expect(spinner()).toHaveLength(0);
  expect(host.querySelector("li:last-child")?.textContent).toBe("latest");
  await update("loading");
  expect(spinner()).toHaveLength(1);
  await update("ready");
  expect(spinner()).toHaveLength(0);
  await update("unavailable");
  expect(spinner()).toHaveLength(0);
});
