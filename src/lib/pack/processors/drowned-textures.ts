import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import {
  decodePngToRgbaSync,
  decodeTgaToRgba,
  encodeRgbaToPngSync,
  encodeRgbaToTgaSync,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
} from './image';
import type { TextureConversion } from './vanilla-entity-textures';

const javaRoot = 'assets/minecraft/textures/entity/';
const bedrockRoot = 'textures/entity/';
export const JAVA_DROWNED_BODY = javaRoot + 'zombie/drowned.png';
export const JAVA_DROWNED_OUTER = javaRoot + 'zombie/drowned_outer_layer.png';
export const BEDROCK_DROWNED_TGA = bedrockRoot + 'zombie/drowned.tga';

type BoxMapping = {
  je: readonly [number, number];
  be: readonly [number, number];
  w: number;
  h: number;
  d: number;
};

// Verified against Mojang/bedrock-samples@8f675ac (geometry.zombie.drowned.v1.16)
// and misode/mcmeta@b0868e0 (Java 26.4 drowned.png + drowned_outer_layer.png).
// Exact visible RGB equality confirmed across all 12 disjoint 64×64 box nets.
// Both editions mirror leftArm, leftLeg, leftSleeve, and leftPants identically.
const INNER_BOXES: readonly BoxMapping[] = [
  { je: [0, 0], be: [0, 0], w: 8, h: 8, d: 8 },       // head
  { je: [16, 16], be: [16, 16], w: 8, h: 12, d: 4 },  // body
  { je: [0, 16], be: [0, 16], w: 4, h: 12, d: 4 },    // rightArm
  { je: [40, 16], be: [40, 16], w: 4, h: 12, d: 4 },  // leftArm
  { je: [16, 48], be: [16, 48], w: 4, h: 12, d: 4 },  // rightLeg
  { je: [32, 48], be: [32, 48], w: 4, h: 12, d: 4 },  // leftLeg
];

// Note: rightSleeve (JE 32,48 <-> BE 48,48) and leftPants (JE 0,16 <-> BE 0,32) are swapped.
const OUTER_BOXES: readonly BoxMapping[] = [
  { je: [0, 0], be: [32, 0], w: 8, h: 8, d: 8 },      // hat
  { je: [16, 16], be: [16, 32], w: 8, h: 12, d: 4 },  // jacket
  { je: [32, 48], be: [48, 48], w: 4, h: 12, d: 4 },  // rightSleeve
  { je: [40, 16], be: [40, 32], w: 4, h: 12, d: 4 },  // leftSleeve
  { je: [16, 48], be: [0, 48], w: 4, h: 12, d: 4 },   // rightPants
  { je: [0, 16], be: [0, 32], w: 4, h: 12, d: 4 },    // leftPants
];

const ATLAS_SIZE = 64;

type Image = NonNullable<ReturnType<typeof decodePngToRgbaSync>>;

function boxFaceRects([u, v]: readonly [number, number], w: number, h: number, d: number) {
  return [
    [u + d, v, 2 * w, d],
    [u, v + d, 2 * (w + d), h],
  ] as const;
}

function scaleFor(image: Image): number {
  const scale = image.width / ATLAS_SIZE;
  if (!Number.isInteger(scale) || scale <= 0 || image.height !== ATLAS_SIZE * scale) return 0;
  if (image.width > MAX_IMAGE_DIMENSION || image.width * image.height > MAX_IMAGE_PIXELS) return 0;
  return scale;
}

function hasNonBinaryAlpha(image: Image, boxes: readonly BoxMapping[], side: 'je' | 'be', scale: number): boolean {
  for (const box of boxes) {
    for (const [x, y, fw, fh] of boxFaceRects(box[side], box.w, box.h, box.d)) {
      for (let row = y * scale; row < (y + fh) * scale; row++) {
        for (let col = x * scale; col < (x + fw) * scale; col++) {
          const a = image.rgba[(row * image.width + col) * 4 + 3];
          if (a !== 0 && a !== 255) return true;
        }
      }
    }
  }
  return false;
}

function hasVisibleOutside(image: Image, boxes: readonly BoxMapping[], side: 'je' | 'be', scale: number): boolean {
  const covered = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE);
  for (const box of boxes) {
    for (const [x, y, fw, fh] of boxFaceRects(box[side], box.w, box.h, box.d)) {
      for (let row = y; row < y + fh; row++) {
        for (let col = x; col < x + fw; col++) covered[row * ATLAS_SIZE + col] = 1;
      }
    }
  }
  for (let row = 0; row < image.height; row++) {
    const baseRow = Math.floor(row / scale) * ATLAS_SIZE;
    for (let col = 0; col < image.width; col++) {
      if (covered[baseRow + Math.floor(col / scale)]) continue;
      if (image.rgba[(row * image.width + col) * 4 + 3] !== 0) return true;
    }
  }
  return false;
}

function copyBox(
  source: Image,
  target: Uint8Array,
  fromOrigin: readonly [number, number],
  toOrigin: readonly [number, number],
  w: number,
  h: number,
  d: number,
  scale: number,
): void {
  const fromRects = boxFaceRects(fromOrigin, w, h, d);
  const toRects = boxFaceRects(toOrigin, w, h, d);
  for (let i = 0; i < fromRects.length; i++) {
    const [sx, sy, rw, rh] = fromRects[i];
    const [tx, ty] = toRects[i];
    const rowBytes = rw * scale * 4;
    for (let row = 0; row < rh * scale; row++) {
      const from = ((sy * scale + row) * source.width + sx * scale) * 4;
      const to = ((ty * scale + row) * source.width + tx * scale) * 4;
      target.set(source.rgba.subarray(from, from + rowBytes), to);
    }
  }
}

function skipped(warning: string): TextureConversion {
  return { files: [], warning };
}

/** Match adult drowned texture paths only. Baby drowned (A2) is intentionally excluded. */
export function isAdultDrownedTexturePath(path: string, toBedrock: boolean): boolean {
  const lower = path.toLowerCase();
  if (toBedrock) {
    return lower === javaRoot + 'zombie/drowned.png' ||
      lower === javaRoot + 'zombie/drowned_outer_layer.png' ||
      lower === javaRoot + 'zombie/drowned.tga' ||
      lower === javaRoot + 'zombie/drowned_outer_layer.tga';
  }
  return lower === bedrockRoot + 'zombie/drowned.tga' ||
    lower === bedrockRoot + 'zombie/drowned.png';
}

export function hasBedrockDrownedModel(entries: Iterable<[string, Uint8Array]>): boolean {
  const isDrownedId = (id: string) => id.split(':').some(name => /^geometry\.(?:zombie\.)?drowned(?:\.|$)/i.test(name));
  for (const [path, bytes] of entries) {
    if (!/^(?:models|render_controllers)\/.+\.json$/i.test(path)) continue;
    if (/(?:^|[\/_.-])drowned(?:[\/_.-]|$)/i.test(path) && !/baby/i.test(path)) return true;
    if (!path.toLowerCase().startsWith('models/')) continue;
    try {
      const data = parseJsonc(strFromU8(bytes)) as Record<string, unknown> | null;
      if (!data) continue;
      if (Object.keys(data).some(isDrownedId)) return true;
      const modern = data['minecraft:geometry'];
      if (Array.isArray(modern) && modern.some(model =>
        typeof model?.description?.identifier === 'string' && isDrownedId(model.description.identifier))) return true;
    } catch {
      // Malformed unrelated model files do not establish a drowned override.
    }
  }
  return false;
}

/**
 * Exact adult drowned UV conversion for Java 26.4 <-> Bedrock 1.26.70.
 * Non-binary alpha is warned and skipped rather than rounded or mapped to an
 * unverified Bedrock material mask.
 */
export function convertAdultDrownedTexture(
  path: string,
  bytes: Uint8Array,
  toBedrock: boolean,
  readPeer: (path: string) => Uint8Array | undefined,
  usesCustomModel: (path: string) => boolean,
): TextureConversion | undefined {
  if (!isAdultDrownedTexturePath(path, toBedrock)) return;
  const lower = path.toLowerCase();

  if (usesCustomModel(path)) {
    return skipped('Custom drowned model uses this texture; vanilla UV conversion was skipped');
  }

  if (toBedrock) {
    if (lower.endsWith('.tga')) return skipped('Java drowned textures must be PNG');
    if (lower === JAVA_DROWNED_OUTER) {
      return skipped('Drowned outer layer requires the matching Java drowned texture');
    }
    const outerBytes = readPeer(JAVA_DROWNED_OUTER);
    if (!outerBytes) {
      return skipped('Adult drowned conversion requires the matching Java drowned_outer_layer.png');
    }
    const inner = decodePngToRgbaSync(bytes);
    const outer = decodePngToRgbaSync(outerBytes);
    if (!inner || !outer) return skipped('Invalid adult drowned texture PNG');
    const scale = scaleFor(inner);
    if (!scale || scaleFor(outer) !== scale) {
      return skipped('Adult drowned body and outer layer PNGs must share a verified 64×64 scale');
    }
    if (hasNonBinaryAlpha(inner, INNER_BOXES, 'je', scale) || hasNonBinaryAlpha(outer, OUTER_BOXES, 'je', scale)) {
      return skipped('Drowned texture contains non-binary alpha; Bedrock drowned material semantics are unverified and conversion was skipped');
    }
    const out = new Uint8Array(inner.rgba.length);
    for (const box of INNER_BOXES) copyBox(inner, out, box.je, box.be, box.w, box.h, box.d, scale);
    for (const box of OUTER_BOXES) copyBox(outer, out, box.je, box.be, box.w, box.h, box.d, scale);
    const cropped = hasVisibleOutside(inner, INNER_BOXES, 'je', scale) ||
      hasVisibleOutside(outer, OUTER_BOXES, 'je', scale);
    return {
      files: [{ path: BEDROCK_DROWNED_TGA, bytes: encodeRgbaToTgaSync(inner.width, inner.height, out) }],
      merged: [JAVA_DROWNED_OUTER],
      warning: cropped ? 'Artwork outside the verified adult drowned UVs was omitted from the Bedrock atlas' : undefined,
    };
  }

  const isTga = lower === BEDROCK_DROWNED_TGA;
  const image = isTga ? decodeTgaToRgba(bytes) : decodePngToRgbaSync(bytes);
  if (!image) return skipped('Invalid adult drowned texture image');
  const scale = scaleFor(image);
  if (!scale) {
    return skipped('Adult drowned texture does not match the verified 64×64 Bedrock atlas');
  }
  const allBoxes = [...INNER_BOXES, ...OUTER_BOXES];
  if (hasNonBinaryAlpha(image, allBoxes, 'be', scale)) {
    return skipped('Drowned texture contains non-binary alpha; Bedrock drowned material semantics are unverified and conversion was skipped');
  }
  const innerOut = new Uint8Array(image.rgba.length);
  const outerOut = new Uint8Array(image.rgba.length);
  for (const box of INNER_BOXES) copyBox(image, innerOut, box.be, box.je, box.w, box.h, box.d, scale);
  for (const box of OUTER_BOXES) copyBox(image, outerOut, box.be, box.je, box.w, box.h, box.d, scale);
  const cropped = hasVisibleOutside(image, allBoxes, 'be', scale);
  return {
    files: [
      { path: JAVA_DROWNED_BODY, bytes: encodeRgbaToPngSync(image.width, image.height, innerOut) },
      { path: JAVA_DROWNED_OUTER, bytes: encodeRgbaToPngSync(image.width, image.height, outerOut) },
    ],
    warning: cropped ? 'Artwork outside the verified adult drowned UVs was omitted from the Java atlases' : undefined,
  };
}
