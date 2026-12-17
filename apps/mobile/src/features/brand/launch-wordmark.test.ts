import assert from "node:assert/strict";
import { test } from "node:test";
import { launchWordmark } from "./launch-wordmark";

test("launch uses Chinese name for all Chinese variants only", () => {
  for (const locale of ["zh", "zh-CN", "zh-Hans-CN", "zh-Hant", "zh_TW"]) {
    assert.equal(launchWordmark(locale), "灵枢");
  }
  for (const locale of ["en", "en-US", "en-GB", "de", "ja"]) {
    assert.equal(launchWordmark(locale), "Lynxus");
  }
});
