import { describe, expect, it } from "vite-plus/test";
import { resizedSidebarWidth, shouldSnapSidebar, SIDEBAR_COLLAPSE_WIDTH } from "./sidebar-width";

describe("sidebar resize", () => {
  it("uses the gesture origin rather than accumulating total translation", () => {
    expect(resizedSidebarWidth(320, 20, 900)).toBe(340);
    expect(resizedSidebarWidth(320, 40, 900)).toBe(360);
    expect(resizedSidebarWidth(320, 0, 900)).toBe(320);
  });

  it("leaves a readable detail pane and allows dragging past the snap threshold", () => {
    expect(resizedSidebarWidth(320, 1000, 900)).toBe(580);
    expect(resizedSidebarWidth(320, -1000, 900)).toBe(160);
    expect(resizedSidebarWidth(320, -110, 900)).toBeLessThan(SIDEBAR_COLLAPSE_WIDTH);
  });
});

describe("sidebar snap on release", () => {
  it.each([
    [280, -8, false],
    [276, -18, false],
    [220, -24, false],
    [184, -14, false],
    [280, -60, true],
    [320, -80, false],
    [320, -100, true],
    [184, -56, true],
    [160, -56, true],
    [220, 30, false],
  ])("from %i with a %i point drag, snap is %s", (start, translation, expected) => {
    expect(shouldSnapSidebar(start, translation)).toBe(expected);
  });

  it("uses the final position after crossing the threshold and dragging back", () => {
    const start = 280;
    expect(shouldSnapSidebar(start, -90)).toBe(true);
    expect(shouldSnapSidebar(start, -24)).toBe(false);
  });
});
