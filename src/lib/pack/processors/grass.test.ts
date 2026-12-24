import { describe, expect, it } from 'vitest';
import {
  compositeJavaGrassSideToBedrockTga,
  compositeSnowyGrassSide,
  splitBedrockGrassSideForJava,
} from './grass';
import {
  decodePngToRgbaSync,
  decodeTgaToRgba,
  encodeRgbaToPngSync,
  encodeRgbaToTgaSync,
} from './image';

describe('grass texture processor', () => {
  it('compositeSnowyGrassSide handles opaque pass-through, alpha compositing, fallback dirt, strips, and invalid input', async () => {
    expect(await compositeSnowyGrassSide(new Uint8Array([1, 2, 3]))).toBeNull();

    // Completely opaque (alpha >= 250) skips dirt blending
    const opaqueRgba = new Uint8Array(2 * 2 * 4);
    for (let i = 0; i < 4; i++) {
      opaqueRgba.set([200, 210, 220, 250], i * 4);
    }
    const opaqueOut = await compositeSnowyGrassSide(
      encodeRgbaToPngSync(2, 2, opaqueRgba),
      encodeRgbaToPngSync(2, 2, new Uint8Array(2 * 2 * 4).fill(10))
    );
    const decodedOpaque = decodePngToRgbaSync(opaqueOut!);
    expect(Array.from(decodedOpaque!.rgba.slice(0, 4))).toEqual([200, 210, 220, 250]);

    // Semi-transparent / transparent snow over custom dirt
    const snowRgba = new Uint8Array([
      255, 255, 255, 255,
      0, 0, 0, 0,
    ]);
    const dirtRgba = new Uint8Array([
      100, 60, 30, 255,
      120, 80, 40, 255,
    ]);
    const composited = await compositeSnowyGrassSide(
      encodeRgbaToPngSync(2, 1, snowRgba),
      encodeRgbaToPngSync(2, 1, dirtRgba)
    );
    const decodedComp = decodePngToRgbaSync(composited!);
    expect(Array.from(decodedComp!.rgba)).toEqual([
      255, 255, 255, 255,
      120, 80, 40, 255,
    ]);

    // Fallback dirt when dirtBytes is omitted or corrupt
    const fallbackA = await compositeSnowyGrassSide(encodeRgbaToPngSync(2, 2, new Uint8Array(2 * 2 * 4)));
    const fallbackB = await compositeSnowyGrassSide(encodeRgbaToPngSync(2, 2, new Uint8Array(2 * 2 * 4)), new Uint8Array([9, 9]));
    expect(fallbackA).toEqual(fallbackB);
    expect(decodePngToRgbaSync(fallbackA!)!.rgba[3]).toBe(255);

    // Animated vertical strip (2x4 snow over 2x2 dirt) tiles dirt across frames
    const stripSnow = new Uint8Array(2 * 4 * 4);
    const smallDirt = new Uint8Array(2 * 2 * 4);
    smallDirt.set([10, 20, 30, 255], 0);
    smallDirt.set([40, 50, 60, 255], (1 * 2 + 1) * 4);
    const stripOut = await compositeSnowyGrassSide(
      encodeRgbaToPngSync(2, 4, stripSnow),
      encodeRgbaToPngSync(2, 2, smallDirt)
    );
    const decodedStrip = decodePngToRgbaSync(stripOut!);
    expect(decodedStrip).toMatchObject({ width: 2, height: 4 });
    // Frame 1 (y=0) and frame 2 (y=2) both sample dirt row 0
    expect(Array.from(decodedStrip!.rgba.slice(0, 4))).toEqual([10, 20, 30, 255]);
    expect(Array.from(decodedStrip!.rgba.slice(2 * 2 * 4, 2 * 2 * 4 + 4))).toEqual([10, 20, 30, 255]);
  });

  it('compositeJavaGrassSideToBedrockTga handles null, side-only, overlay-only, and mismatched sizes', () => {
    expect(compositeJavaGrassSideToBedrockTga(null, null)).toBeNull();
    expect(compositeJavaGrassSideToBedrockTga(new Uint8Array([1, 2]), new Uint8Array([3, 4]))).toBeNull();

    // Side-only sets alpha=0 across all pixels
    const sidePng = encodeRgbaToPngSync(2, 2, new Uint8Array([
      11, 22, 33, 255,
      44, 55, 66, 255,
      77, 88, 99, 255,
      10, 20, 30, 255,
    ]));
    const sideOnlyTga = compositeJavaGrassSideToBedrockTga(sidePng, null);
    const decodedSideOnly = decodeTgaToRgba(sideOnlyTga!);
    expect(decodedSideOnly).toMatchObject({ width: 2, height: 2 });
    expect(decodedSideOnly!.rgba[3]).toBe(0);
    expect(Array.from(decodedSideOnly!.rgba.slice(0, 3))).toEqual([11, 22, 33]);

    // Overlay-only fills transparent area with fallback dirt (alpha=0) and opaque overlay with alpha=255
    const overlayPng = encodeRgbaToPngSync(2, 1, new Uint8Array([
      200, 210, 220, 128,
      0, 0, 0, 0,
    ]));
    const overlayOnlyTga = compositeJavaGrassSideToBedrockTga(null, overlayPng);
    const decodedOverlayOnly = decodeTgaToRgba(overlayOnlyTga!);
    expect(Array.from(decodedOverlayOnly!.rgba.slice(0, 4))).toEqual([200, 210, 220, 255]);
    expect(decodedOverlayOnly!.rgba[7]).toBe(0);

    // Resolution mismatch: 4x4 side + 2x2 overlay
    const side4 = encodeRgbaToPngSync(4, 4, new Uint8Array(4 * 4 * 4).fill(50));
    const overlay2 = encodeRgbaToPngSync(2, 2, new Uint8Array([
      210, 220, 230, 255, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0,
    ]));
    const mixedTga = compositeJavaGrassSideToBedrockTga(side4, overlay2);
    const decodedMixed = decodeTgaToRgba(mixedTga!);
    expect(decodedMixed).toMatchObject({ width: 4, height: 4 });
    // Top-left 2x2 quadrant samples overlay (0,0) -> alpha=255
    expect(Array.from(decodedMixed!.rgba.slice(0, 4))).toEqual([210, 220, 230, 255]);
    expect(decodedMixed!.rgba[(1 * 4 + 1) * 4 + 3]).toBe(255);
    // Bottom-right samples transparent overlay -> side RGB with alpha=0
    expect(Array.from(decodedMixed!.rgba.slice((3 * 4 + 3) * 4, (3 * 4 + 3) * 4 + 4))).toEqual([50, 50, 50, 0]);
  });

  it('splitBedrockGrassSideForJava skips overlay when input lacks both alpha=0 and alpha>=128 or is invalid', () => {
    expect(splitBedrockGrassSideForJava(new Uint8Array([1, 2, 3]))).toBeNull();

    const allOpaque = encodeRgbaToTgaSync(2, 2, new Uint8Array([
      10, 20, 30, 255, 10, 20, 30, 255,
      10, 20, 30, 255, 10, 20, 30, 255,
    ]));
    const splitOpaque = splitBedrockGrassSideForJava(allOpaque);
    expect(splitOpaque?.overlayPng).toBeNull();
    expect(decodePngToRgbaSync(splitOpaque!.sidePng)).toMatchObject({ width: 2, height: 2 });

    const allTransparent = encodeRgbaToTgaSync(2, 2, new Uint8Array(2 * 2 * 4));
    const splitTransparent = splitBedrockGrassSideForJava(allTransparent);
    expect(splitTransparent?.overlayPng).toBeNull();
  });

  it('splitBedrockGrassSideForJava treats near-zero alpha (e.g. 2) as untinted dirt mask', () => {
    // John Smith Legacy Bedrock authors dirt pixels with alpha=2, grass with alpha=255
    const masked = encodeRgbaToPngSync(2, 1, new Uint8Array([
      80, 60, 40, 2,
      200, 200, 200, 255,
    ]));
    const split = splitBedrockGrassSideForJava(masked);
    expect(split?.overlayPng).not.toBeNull();
    const side = decodePngToRgbaSync(split!.sidePng)!;
    // Dirt pixel keeps its RGB and becomes fully opaque
    expect(Array.from(side.rgba.slice(0, 4))).toEqual([80, 60, 40, 255]);
    expect(side.rgba[7]).toBe(255);
    const overlay = decodePngToRgbaSync(split!.overlayPng!)!;
    expect(overlay.rgba[3]).toBe(0);
    expect(Array.from(overlay.rgba.slice(4, 8))).toEqual([200, 200, 200, 255]);

    // All low-alpha (no tinted pixels) still becomes an opaque side, no overlay
    const allLow = encodeRgbaToPngSync(1, 1, new Uint8Array([80, 60, 40, 2]));
    const splitLow = splitBedrockGrassSideForJava(allLow);
    expect(splitLow?.overlayPng).toBeNull();
    expect(Array.from(decodePngToRgbaSync(splitLow!.sidePng)!.rgba)).toEqual([80, 60, 40, 255]);
  });

  it('splitBedrockGrassSideForJava opacifies all-semi-transparent tint mask (alpha 128-254)', () => {
    const semi = encodeRgbaToPngSync(2, 1, new Uint8Array([
      200, 200, 200, 128,
      200, 200, 200, 254,
    ]));
    const split = splitBedrockGrassSideForJava(semi);
    expect(split?.overlayPng).not.toBeNull();
    const side = decodePngToRgbaSync(split!.sidePng)!;
    expect(side.rgba[3]).toBe(255);
    expect(side.rgba[7]).toBe(255);
    const overlay = decodePngToRgbaSync(split!.overlayPng!)!;
    expect(overlay.rgba[3]).toBe(255);
    expect(overlay.rgba[7]).toBe(255);
  });
});
