import assert from "node:assert/strict";
import { test } from "node:test";
import { androidSessionAnchorScope, androidSessionInitialIndex, createAndroidSessionAnchorCache } from "./android-session-list-anchor";

test("inner and cover lists preserve the visible session across recalc and grouping", () => {
  const rows = Array.from({ length: 662 }, (_, i) => ({ key: `session-${i}` }));
  const cache = createAndroidSessionAnchorCache();
  cache.remember(androidSessionAnchorScope("nuc", ["a", "b"], " 会话 "), rows[485]!.key);
  const anchor = cache.read(androidSessionAnchorScope("nuc", ["b", "a"], "会话"));
  assert.equal(androidSessionInitialIndex(rows.slice(6), anchor), 479);
  assert.equal(androidSessionInitialIndex(rows.slice(500), anchor), 0);
  assert.equal(cache.read(androidSessionAnchorScope("nuc", ["a"], "会话")), undefined);
});
