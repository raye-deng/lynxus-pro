import { PNG } from "pngjs";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const CLASSIC_MAC_ICON_SIZE = 1024;
export const CLASSIC_MAC_ICON_BODY_INSET = 100;
export const CLASSIC_MAC_ICON_BODY_SIZE = 824;

export const WINDOWS_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;

export interface PngIconImage {
  readonly size: number;
  readonly contents: Buffer;
}

export interface PngAlphaBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface MacIconInspection {
  readonly width: number;
  readonly height: number;
  readonly visibleBounds: PngAlphaBounds | undefined;
  readonly opaqueBounds: PngAlphaBounds | undefined;
}

const includePixel = (
  bounds: PngAlphaBounds | undefined,
  x: number,
  y: number,
): PngAlphaBounds => ({
  left: Math.min(bounds?.left ?? x, x),
  top: Math.min(bounds?.top ?? y, y),
  right: Math.max(bounds?.right ?? x + 1, x + 1),
  bottom: Math.max(bounds?.bottom ?? y + 1, y + 1),
});

const hasSameBounds = (
  actual: PngAlphaBounds | undefined,
  expected: PngAlphaBounds,
): boolean =>
  actual?.left === expected.left &&
  actual.top === expected.top &&
  actual.right === expected.right &&
  actual.bottom === expected.bottom;

export function inspectMacIconPng(contents: Buffer): MacIconInspection {
  const png = PNG.sync.read(contents);
  let visibleBounds: PngAlphaBounds | undefined;
  let opaqueBounds: PngAlphaBounds | undefined;

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const alpha = png.data[(y * png.width + x) * 4 + 3];
      if (alpha === undefined || alpha === 0) continue;
      visibleBounds = includePixel(visibleBounds, x, y);
      if (alpha === 255) opaqueBounds = includePixel(opaqueBounds, x, y);
    }
  }

  return { width: png.width, height: png.height, visibleBounds, opaqueBounds };
}

export function validateClassicMacIconPng(contents: Buffer): string | undefined {
  const inspection = inspectMacIconPng(contents);
  if (
    inspection.width !== CLASSIC_MAC_ICON_SIZE ||
    inspection.height !== CLASSIC_MAC_ICON_SIZE
  ) {
    return `expected ${CLASSIC_MAC_ICON_SIZE}x${CLASSIC_MAC_ICON_SIZE}, got ${inspection.width}x${inspection.height}`;
  }

  const expectedBodyBounds = {
    left: CLASSIC_MAC_ICON_BODY_INSET,
    top: CLASSIC_MAC_ICON_BODY_INSET,
    right: CLASSIC_MAC_ICON_BODY_INSET + CLASSIC_MAC_ICON_BODY_SIZE,
    bottom: CLASSIC_MAC_ICON_BODY_INSET + CLASSIC_MAC_ICON_BODY_SIZE,
  };
  if (!hasSameBounds(inspection.opaqueBounds, expectedBodyBounds)) {
    return `expected opaque body bounds ${JSON.stringify(expectedBodyBounds)}, got ${JSON.stringify(
      inspection.opaqueBounds,
    )}`;
  }

  const visible = inspection.visibleBounds;
  if (
    visible === undefined ||
    (visible.left >= expectedBodyBounds.left &&
      visible.top >= expectedBodyBounds.top &&
      visible.right <= expectedBodyBounds.right &&
      visible.bottom <= expectedBodyBounds.bottom)
  ) {
    return "expected the native Icon Composer shadow to extend beyond the opaque body";
  }

  return undefined;
}

export function readPngDimensions(contents: Buffer): {
  readonly width: number;
  readonly height: number;
} {
  if (
    contents.length < 24 ||
    !contents.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
    contents.toString("ascii", 12, 16) !== "IHDR"
  ) {
    throw new Error("Icon Composer produced an invalid PNG.");
  }

  return {
    width: contents.readUInt32BE(16),
    height: contents.readUInt32BE(20),
  };
}

export function encodePngIco(images: ReadonlyArray<PngIconImage>): Buffer {
  if (images.length === 0) {
    throw new Error("An ICO file requires at least one PNG rendition.");
  }

  const seenSizes = new Set<number>();
  for (const image of images) {
    if (!Number.isInteger(image.size) || image.size < 1 || image.size > 256) {
      throw new Error(`ICO rendition size must be an integer from 1 to 256, got ${image.size}.`);
    }
    if (seenSizes.has(image.size)) {
      throw new Error(`ICO rendition size ${image.size} was provided more than once.`);
    }
    if (image.contents.length === 0) {
      throw new Error(`ICO rendition ${image.size}x${image.size} is empty.`);
    }
    seenSizes.add(image.size);
  }

  const headerSize = 6;
  const directoryEntrySize = 16;
  const directorySize = directoryEntrySize * images.length;
  const header = Buffer.alloc(headerSize + directorySize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let imageOffset = header.length;
  images.forEach((image, index) => {
    const entryOffset = headerSize + index * directoryEntrySize;
    const encodedSize = image.size === 256 ? 0 : image.size;
    header.writeUInt8(encodedSize, entryOffset);
    header.writeUInt8(encodedSize, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2);
    header.writeUInt8(0, entryOffset + 3);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(image.contents.length, entryOffset + 8);
    header.writeUInt32LE(imageOffset, entryOffset + 12);
    imageOffset += image.contents.length;
  });

  return Buffer.concat([header, ...images.map((image) => image.contents)]);
}
