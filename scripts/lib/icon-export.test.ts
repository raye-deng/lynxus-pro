import { assert, describe, it } from "@effect/vitest";
import { PNG } from "pngjs";

import {
  CLASSIC_MAC_ICON_BODY_INSET,
  CLASSIC_MAC_ICON_BODY_SIZE,
  CLASSIC_MAC_ICON_SIZE,
  encodePngIco,
  inspectMacIconPng,
  validateClassicMacIconPng,
} from "./icon-export.ts";

const pngHeader = (width: number, height: number) => {
  const contents = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(contents);
  contents.write("IHDR", 12, "ascii");
  contents.writeUInt32BE(width, 16);
  contents.writeUInt32BE(height, 20);
  return contents;
};

describe("icon export", () => {
  it("encodes PNG renditions into an ICO directory", () => {
    const small = pngHeader(16, 16);
    const large = pngHeader(256, 256);
    const ico = encodePngIco([
      { size: 16, contents: small },
      { size: 256, contents: large },
    ]);

    assert.equal(ico.readUInt16LE(2), 1);
    assert.equal(ico.readUInt16LE(4), 2);
    assert.equal(ico.readUInt8(6), 16);
    assert.equal(ico.readUInt8(22), 0);
    assert.equal(ico.readUInt32LE(18), 38);
    assert.equal(ico.readUInt32LE(34), 38 + small.length);
    assert.deepEqual(ico.subarray(38, 38 + small.length), small);
    assert.deepEqual(ico.subarray(38 + small.length), large);
  });

  it("accepts a classic macOS icon body with a native shadow", () => {
    const png = new PNG({ width: CLASSIC_MAC_ICON_SIZE, height: CLASSIC_MAC_ICON_SIZE });
    for (let y = 76; y < 964; y += 1) {
      for (let x = 68; x < 956; x += 1) {
        png.data[(y * png.width + x) * 4 + 3] = 64;
      }
    }
    for (
      let y = CLASSIC_MAC_ICON_BODY_INSET;
      y < CLASSIC_MAC_ICON_BODY_INSET + CLASSIC_MAC_ICON_BODY_SIZE;
      y += 1
    ) {
      for (
        let x = CLASSIC_MAC_ICON_BODY_INSET;
        x < CLASSIC_MAC_ICON_BODY_INSET + CLASSIC_MAC_ICON_BODY_SIZE;
        x += 1
      ) {
        png.data[(y * png.width + x) * 4 + 3] = 255;
      }
    }

    const contents = PNG.sync.write(png);
    assert.isUndefined(validateClassicMacIconPng(contents));
    assert.deepEqual(inspectMacIconPng(contents).opaqueBounds, {
      left: 100,
      top: 100,
      right: 924,
      bottom: 924,
    });
  });

  it("rejects a full-bleed macOS icon", () => {
    const png = new PNG({ width: CLASSIC_MAC_ICON_SIZE, height: CLASSIC_MAC_ICON_SIZE });
    png.data.fill(255);

    assert.match(
      validateClassicMacIconPng(PNG.sync.write(png)) ?? "",
      /expected opaque body bounds/u,
    );
  });
});
