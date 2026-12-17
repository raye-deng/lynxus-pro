import { expect, test } from "vite-plus/test";
import { deriveWorkspacePaneLayout } from "../../lib/layout";
import {
  androidWorkspaceViewportWidth,
  deriveAndroidWorkspaceLayout,
} from "./android-fold-workspace-metrics";

test("the first Fold6 cover frame uses the native window, not the old sidebar width", () => {
  for (const [inner, cover, oldSidebar] of [
    [864, 398, 300],
    [864, 430, 348],
    [980, 360, 318],
  ] as const) {
    const width = androidWorkspaceViewportWidth(cover, { windowWidth: inner, width: oldSidebar });
    expect(width).toBe(cover);
    expect(deriveAndroidWorkspaceLayout(width, 870).listPaneWidth).toBeNull();
    const reopened = androidWorkspaceViewportWidth(inner, { windowWidth: cover, width: cover });
    expect(deriveAndroidWorkspaceLayout(reopened, 870).usesSplitView).toBe(true);
  }
  expect(androidWorkspaceViewportWidth(864, { windowWidth: 864, width: 822 })).toBe(822);
});

test("portrait cover windows keep the active page full-width, even with a saved open sidebar", () => {
  // The generic medium width class (600–719 dp) formerly split even a tall cover.
  for (const [width, height] of [
    [402, 860],
    [612, 1000],
    [690, 1100],
    [752, 1640],
  ] as const) {
    const layout = deriveAndroidWorkspaceLayout(width, height);
    expect(layout.usesSplitView).toBe(false);
    expect(layout.listPaneWidth).toBeNull();
    const panes = deriveWorkspacePaneLayout({
      layout,
      viewportWidth: width,
      primarySidebarPreferredVisible: true,
      auxiliaryPanePreferredVisible: true,
    });
    expect(panes.primarySidebarVisible).toBe(false);
    expect(panes.auxiliaryPaneVisible).toBe(false);
    expect(panes.contentPaneWidth).toBe(width);
  }
  expect(deriveAndroidWorkspaceLayout(784, 860).usesSplitView).toBe(true);
  expect(deriveAndroidWorkspaceLayout(965, 665).usesSplitView).toBe(true);
});

test("closing to cover and reopening can settle independently of the old pane width", () => {
  const inner = { width: 864, height: 880 };
  const cover = { width: 620, height: 1180 };
  const old = { windowWidth: inner.width, width: 828 };
  const folded = androidWorkspaceViewportWidth(cover.width, old);
  expect(deriveAndroidWorkspaceLayout(folded, cover.height).usesSplitView).toBe(false);
  const opened = androidWorkspaceViewportWidth(inner.width, {
    windowWidth: cover.width,
    width: 614,
  });
  expect(deriveAndroidWorkspaceLayout(opened, inner.height).usesSplitView).toBe(true);
});
