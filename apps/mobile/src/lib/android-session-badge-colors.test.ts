import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProjectIconColor } from "@lynxus-pro/contracts";
import { androidSessionBadgeColors } from "./android-session-badge-colors";

function luminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

test("each project glyph has at least 4.5:1 contrast in light and dark mode", () => {
  const palette: ProjectIconColor[] = [
    "gray", "red", "orange", "amber", "yellow", "lime", "green", "emerald",
    "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
  ];
  for (const dark of [false, true]) {
    const distinctColors = new Set<string>();
    for (const tone of palette) {
      const { color, backgroundColor } = androidSessionBadgeColors(tone, dark);
      distinctColors.add(color);
      const fg = luminance(color);
      const bg = luminance(backgroundColor);
      assert.ok((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5, tone);
    }
    assert.equal(distinctColors.size, palette.length);
  }
});
