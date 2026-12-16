import { describe, expect, it } from 'vitest';
import {
  DIAL_ITEM_SPECS,
  classifyBedrockDialPath,
  classifyJavaDialPath,
  sliceDialAtlas,
  stitchDialAtlas,
} from './items';
import {
  decodePngToRgbaSync,
  encodeRgbaToPngSync,
  getPngDimensions,
} from './image';

describe('dial item processor', () => {
  it('classifyJavaDialPath classifies frames, legacy strips, and rejects out-of-range inputs', () => {
    expect(classifyJavaDialPath('assets/minecraft/textures/item/compass_00.png')).toEqual({
      kind: 'compass',
      mode: 'frame',
      index: 0,
    });
    expect(classifyJavaDialPath('assets/minecraft/textures/item/compass_31.png')).toEqual({
      kind: 'compass',
      mode: 'frame',
      index: 31,
    });
    expect(classifyJavaDialPath('assets/minecraft/textures/item/compass_32.png')).toBeNull();

    expect(classifyJavaDialPath('assets/minecraft/textures/item/recovery_compass_31.png')).toEqual({
      kind: 'recovery_compass',
      mode: 'frame',
      index: 31,
    });
    expect(classifyJavaDialPath('assets/minecraft/textures/item/recovery_compass_32.png')).toBeNull();
    expect(classifyJavaDialPath('assets/minecraft/textures/item/recovery_compass.png')).toBeNull();

    expect(classifyJavaDialPath('assets/minecraft/textures/item/clock_63.png')).toEqual({
      kind: 'clock',
      mode: 'frame',
      index: 63,
    });
    expect(classifyJavaDialPath('assets/minecraft/textures/item/clock_64.png')).toBeNull();

    expect(classifyJavaDialPath('assets/minecraft/textures/items/compass.png')).toEqual({
      kind: 'compass',
      mode: 'strip',
    });
    expect(classifyJavaDialPath('assets/minecraft/textures/item/clock.png')).toEqual({
      kind: 'clock',
      mode: 'strip',
    });
  });

  it('classifyBedrockDialPath matches PNG/TGA case-insensitively with expected priority', () => {
    expect(classifyBedrockDialPath('textures/items/compass_atlas.PNG')).toEqual({
      kind: 'compass',
      role: 'atlas',
      priority: 2,
    });
    expect(classifyBedrockDialPath('textures/items/lodestonecompass_atlas.TGA')).toEqual({
      kind: 'compass',
      role: 'atlas',
      priority: 1,
    });
    expect(classifyBedrockDialPath('textures/items/compass_item.png')).toEqual({
      kind: 'compass',
      role: 'icon',
      priority: 0,
    });
    expect(classifyBedrockDialPath('textures/items/recovery_compass_atlas.png')).toEqual({
      kind: 'recovery_compass',
      role: 'atlas',
      priority: 2,
    });
    expect(classifyBedrockDialPath('textures/items/watch_atlas.png')).toEqual({
      kind: 'clock',
      role: 'atlas',
      priority: 2,
    });
    expect(classifyBedrockDialPath('textures/items/clock_item.tga')).toEqual({
      kind: 'clock',
      role: 'icon',
      priority: 0,
    });
    expect(classifyBedrockDialPath('textures/items/apple.png')).toBeNull();
  });

  it('stitchDialAtlas handles missing/mixed frames, invalid inputs, and MAX_DIAL_ATLAS_DIM guard', () => {
    expect(stitchDialAtlas(new Map(), DIAL_ITEM_SPECS.compass)).toBeNull();
    expect(
      stitchDialAtlas(new Map([[0, new Uint8Array([1, 2, 3])]]), DIAL_ITEM_SPECS.compass)
    ).toBeNull();

    // Missing frame 0 falls back to firstDecoded; missing later frames repeat lastValid; 4x4 resamples to 8x8
    const frame2Rgba = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 8 * 8; i++) frame2Rgba.set([20, 40, 60, 255], i * 4);
    const frame19Rgba = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 4 * 4; i++) frame19Rgba.set([200, 100, 50, 255], i * 4);

    const frames = new Map<number, Uint8Array>([
      [2, encodeRgbaToPngSync(8, 8, frame2Rgba)],
      [19, encodeRgbaToPngSync(4, 4, frame19Rgba)],
    ]);
    const stitched = stitchDialAtlas(frames, DIAL_ITEM_SPECS.compass);
    expect(stitched).not.toBeNull();
    expect(getPngDimensions(stitched!.atlasPng)).toEqual({ width: 8, height: 8 * 32 });
    expect(getPngDimensions(stitched!.iconPng)).toEqual({ width: 8, height: 8 });

    const decodedAtlas = decodePngToRgbaSync(stitched!.atlasPng)!;
    // Frame 0 uses firstDecoded (frame2)
    expect(Array.from(decodedAtlas.rgba.slice(0, 4))).toEqual([20, 40, 60, 255]);
    // Frame 19 (resampled from 4x4) becomes iconPng
    const decodedIcon = decodePngToRgbaSync(stitched!.iconPng)!;
    expect(Array.from(decodedIcon.rgba.slice(0, 4))).toEqual([200, 100, 50, 255]);

    // Size guard: 257 * 32 = 8224 > 8192 returns null
    const oversizedFrame = encodeRgbaToPngSync(257, 257, new Uint8Array(257 * 257 * 4));
    expect(stitchDialAtlas(new Map([[0, oversizedFrame]]), DIAL_ITEM_SPECS.compass)).toBeNull();
  });

  it('sliceDialAtlas validates aspect ratio, stretches short strips, selects preferred icon, and enforces MAX_DIAL_ATLAS_DIM', () => {
    expect(sliceDialAtlas(new Uint8Array([1, 2, 3]), DIAL_ITEM_SPECS.compass)).toBeNull();
    expect(
      sliceDialAtlas(encodeRgbaToPngSync(16, 24, new Uint8Array(16 * 24 * 4)), DIAL_ITEM_SPECS.compass)
    ).toBeNull();
    expect(
      sliceDialAtlas(encodeRgbaToPngSync(16, 8, new Uint8Array(16 * 8 * 4)), DIAL_ITEM_SPECS.compass)
    ).toBeNull();

    // 4-frame 4x16 compass strip stretched to 32 frames; frame 19 maps to floor(19 * 4 / 32) = source frame 2
    const stripRgba = new Uint8Array(4 * 16 * 4);
    for (let f = 0; f < 4; f++) {
      for (let p = 0; p < 16; p++) {
        const idx = (f * 16 + p) * 4;
        stripRgba[idx] = f * 60;
        stripRgba[idx + 1] = 10;
        stripRgba[idx + 2] = 20;
        stripRgba[idx + 3] = 255;
      }
    }
    const sliced = sliceDialAtlas(encodeRgbaToPngSync(4, 16, stripRgba), DIAL_ITEM_SPECS.compass);
    expect(sliced).not.toBeNull();
    expect(sliced!.frames).toHaveLength(32);
    expect(getPngDimensions(sliced!.stripPng)).toEqual({ width: 4, height: 4 * 32 });
    expect(Array.from(decodePngToRgbaSync(sliced!.iconPng)!.rgba.slice(0, 4))).toEqual([120, 10, 20, 255]);

    // Size guard: 257x257 (srcCount = 1) -> 257 * 32 = 8224 > 8192 returns null
    const oversizedStrip = encodeRgbaToPngSync(257, 257, new Uint8Array(257 * 257 * 4));
    expect(sliceDialAtlas(oversizedStrip, DIAL_ITEM_SPECS.compass)).toBeNull();
  });
});
