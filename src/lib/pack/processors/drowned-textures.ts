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
  mirror?: boolean;
};

// Bone-by-bone UV mapping between Java DrownedModel (26.4) and Bedrock
// geometry.zombie.drowned.v1.16 (Mojang/bedrock-samples@8f675ac).
// All 12 boxes (6 inner + 6 outer) are disjoint on 64×64 atlases.
// Bedrock mirrors leftArm, leftLeg, leftSleeve, and leftPants; Java DrownedModel
// gives those limbs dedicated unmirrored UV boxes.
const INNER_BOXES: readonly BoxMapping[] = [
  { je: [0, 0], be: [0, 0], w: 8, h: 8, d: 8 },                      // head
  { je: [16, 16], be: [16, 16], w: 8, h: 12, d: 4 },                 // body
  { je: [40, 16], be: [0, 16], w: 4, h: 12, d: 4 },                  // rightArm
  { je: [32, 48], be: [40, 16], w: 4, h: 12, d: 4, mirror: true },   // leftArm
  { je: [0, 16], be: [16, 48], w: 4, h: 12, d: 4 },                  // rightLeg
  { je: [16, 48], be: [32, 48], w: 4, h: 12, d: 4, mirror: true },   // leftLeg
];

const OUTER_BOXES: readonly BoxMapping[] = [
  { je: [0, 0], be: [32, 0], w: 8, h: 8, d: 8 },                     // hat
  { je: [16, 16], be: [16, 32], w: 8, h: 12, d: 4 },                 // jacket
  { je: [40, 16], be: [48, 48], w: 4, h: 12, d: 4 },                 // rightSleeve
  { je: [32, 48], be: [40, 32], w: 4, h: 12, d: 4, mirror: true },   // leftSleeve
  { je: [0, 16], be: [0, 48], w: 4, h: 12, d: 4 },                   // rightPants
  { je: [16, 48], be: [0, 32], w: 4, h: 12, d: 4, mirror: true },    // leftPants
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

function copyRect(
  source: Image,
  target: Uint8Array,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  rw: number,
  rh: number,
  scale: number,
  flipX: boolean,
): void {
  const widthPx = rw * scale;
  const rowBytes = widthPx * 4;
  for (let row = 0; row < rh * scale; row++) {
    const fromRow = ((sy * scale + row) * source.width + sx * scale) * 4;
    const toRow = ((ty * scale + row) * source.width + tx * scale) * 4;
    if (!flipX) {
      target.set(source.rgba.subarray(fromRow, fromRow + rowBytes), toRow);
    } else {
      for (let col = 0; col < widthPx; col++) {
        const from = fromRow + (widthPx - 1 - col) * 4;
        const to = toRow + col * 4;
        target.set(source.rgba.subarray(from, from + 4), to);
      }
    }
  }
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
  mirror = false,
): void {
  const [su, sv] = fromOrigin;
  const [tu, tv] = toOrigin;
  if (!mirror) {
    const fromRects = boxFaceRects(fromOrigin, w, h, d);
    const toRects = boxFaceRects(toOrigin, w, h, d);
    for (let i = 0; i < fromRects.length; i++) {
      const [sx, sy, rw, rh] = fromRects[i];
      const [tx, ty] = toRects[i];
      copyRect(source, target, sx, sy, tx, ty, rw, rh, scale, false);
    }
    return;
  }
  // Self-inverse cube-net X-mirror: flip top/bottom/front/back horizontally,
  // and swap left <-> right while flipping each horizontally.
  copyRect(source, target, su + d, sv, tu + d, tv, w, d, scale, true);                         // top
  copyRect(source, target, su + d + w, sv, tu + d + w, tv, w, d, scale, true);                 // bottom
  copyRect(source, target, su + d + w, sv + d, tu, tv + d, d, h, scale, true);                 // left -> right
  copyRect(source, target, su + d, sv + d, tu + d, tv + d, w, h, scale, true);                 // front
  copyRect(source, target, su, sv + d, tu + d + w, tv + d, d, h, scale, true);                 // right -> left
  copyRect(source, target, su + 2 * d + w, sv + d, tu + 2 * d + w, tv + d, w, h, scale, true); // back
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
  const isAdultDrownedName = (name: string) => !/baby/i.test(name);
  const isDrownedId = (id: string) =>
    id.split(':').some(name => /^geometry\.(?:zombie\.)?drowned(?:\.|$)/i.test(name) && isAdultDrownedName(name));
  const isDrownedControllerKey = (key: string) =>
    (/^controller\.render\.drowned(?:\.|$)/i.test(key) ||
      /^controller\.render\.zombie\.v2$/i.test(key)) &&
    isAdultDrownedName(key);
  const isDrownedFilename = (path: string) =>
    /(?:^|[\/_.-])drowned(?:[\/_.-]|$)/i.test(path) && isAdultDrownedName(path);

  for (const [path, bytes] of entries) {
    const lower = path.toLowerCase();
    if (!/^(?:models|render_controllers)\/.+\.json$/i.test(lower)) continue;
    if (lower === 'render_controllers/zombie.v2.render_controllers.json') return true;
    try {
      const data = parseJsonc(strFromU8(bytes)) as Record<string, unknown> | null;
      if (!data) {
        if (isDrownedFilename(lower)) return true;
        continue;
      }
      if (lower.startsWith('models/')) {
        if (Object.keys(data).some(isDrownedId)) return true;
        const modern = data['minecraft:geometry'];
        if (Array.isArray(modern) && modern.some(model =>
          typeof model?.description?.identifier === 'string' && isDrownedId(model.description.identifier))) return true;
      } else {
        const controllers = data['render_controllers'];
        if (controllers && typeof controllers === 'object' && Object.keys(controllers as Record<string, unknown>).some(isDrownedControllerKey)) {
          return true;
        }
        if (isDrownedFilename(lower)) return true;
      }
    } catch {
      if (isDrownedFilename(lower)) return true;
    }
  }
  return false;
}

// In the sampled drowned TGAs (1.20.0–1.26.70) both layers use 252
// for visible color. Only the inner skin carries the additional codes.
// Work on the separated UVs, never on arbitrary padding or a PNG.
function decodeDrownedMaterial(layer: Uint8Array, outer: boolean): boolean {
  let marked = false;
  for (let i = 3; i < layer.length; i += 4) {
    const a = layer[i];
    if (a === 0 || a === 255) continue;
    if (a === 252) marked = true;
    else if (outer || (a !== 191 && a !== 205 && a !== 208)) return false;
    layer[i] = 255;
  }
  return marked;
}

// geometry.frostbite uses the regular skin nets, with separate, unmirrored
// sleeve and trouser boxes. Java addresses the same six nets on each layer.
const frostbiteOuter: readonly BoxMapping['be'][] = [[32, 0], [16, 32], [40, 32], [48, 48], [0, 32], [0, 48]];
export function convertFrostbiteTexture(
  image: Image, target: string, companion: string, toBedrock: boolean, outer?: Image,
): TextureConversion {
  const { width, height, rgba } = image;
  const base = new Uint8Array(rgba.length);
  const coat = toBedrock ? base : new Uint8Array(rgba.length);
  for (const [i, { je, w, h, d }] of INNER_BOXES.entries()) {
    copyBox(image, base, je, je, w, h, d, width / 64);
    if (!toBedrock) copyBox(image, coat, frostbiteOuter[i], je, w, h, d, width / 64);
    else if (outer) copyBox(outer, coat, je, frostbiteOuter[i], w, h, d, width / 64);
  }
  const files = [{ path: target, bytes: encodeRgbaToPngSync(width, height, base) }];
  if (!toBedrock) files.push({ path: companion, bytes: encodeRgbaToPngSync(width, height, coat) });
  return {
    files, merged: outer ? [companion] : undefined,
    warning: toBedrock && !outer ? 'Only the Frostbite base skin was supplied. The outer layer is absent' : undefined,
  };
}

export function convertAdultDrownedTexture(
  path: string,
  bytes: Uint8Array,
  toBedrock: boolean,
  readPeer: (path: string) => Uint8Array | undefined,
  usesCustomModel: (path: string) => boolean,
): TextureConversion | undefined {
  if (!isAdultDrownedTexturePath(path, toBedrock)) return;
  const lower = path.toLowerCase();

  if (toBedrock
    ? usesCustomModel(JAVA_DROWNED_BODY) || usesCustomModel(JAVA_DROWNED_OUTER)
    : usesCustomModel(path)) {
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
    for (const box of INNER_BOXES) copyBox(inner, out, box.je, box.be, box.w, box.h, box.d, scale, box.mirror);
    for (const box of OUTER_BOXES) copyBox(outer, out, box.je, box.be, box.w, box.h, box.d, scale, box.mirror);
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
  const material = hasNonBinaryAlpha(image, allBoxes, 'be', scale);
  const innerOut = new Uint8Array(image.rgba.length);
  const outerOut = new Uint8Array(image.rgba.length);
  for (const box of INNER_BOXES) copyBox(image, innerOut, box.be, box.je, box.w, box.h, box.d, scale, box.mirror);
  for (const box of OUTER_BOXES) copyBox(image, outerOut, box.be, box.je, box.w, box.h, box.d, scale, box.mirror);
  if (material && (!isTga || !decodeDrownedMaterial(innerOut, false) || !decodeDrownedMaterial(outerOut, true))) {
    return skipped('Drowned texture contains non-binary alpha outside the verified Bedrock material profile');
  }
  const cropped = hasVisibleOutside(image, allBoxes, 'be', scale);
  return {
    files: [
      { path: JAVA_DROWNED_BODY, bytes: encodeRgbaToPngSync(image.width, image.height, innerOut) },
      { path: JAVA_DROWNED_OUTER, bytes: encodeRgbaToPngSync(image.width, image.height, outerOut) },
    ],
    warning: material ? 'Only visible drowned UV colors transfer. Bedrock material effects cannot be reproduced in Java'
      : cropped ? 'Artwork outside the verified adult drowned UVs was omitted from the Java atlases' : undefined,
  };
}

// geometry.zombie.baby has two head nets and a single surface on each limb
// and the torso. The two Java layers address those same 684 texels.
const babyBoxes = [
  [3, 3, 6, 6, 6], [35, 3, 6, 6, 6], [16, 16, 4, 5, 2],
  [36, 16, 2, 5, 2], [28, 16, 2, 5, 2], [8, 16, 2, 4, 2], [0, 16, 2, 4, 2],
] as const;

export function convertBabyDrownedTexture(
  image: Image, target: string, companion: string, toBedrock: boolean, outer?: Image, tga = false,
): TextureConversion {
  if (toBedrock && !outer) return skipped('Baby drowned requires its matching outer layer');
  const scale = scaleFor(image);
  if (!scale) return skipped('Expected a 64x64 baby drowned atlas at integer scale');
  const { width, height, rgba } = image;
  const primary = new Uint8Array(rgba.length);
  const hat = toBedrock ? undefined : new Uint8Array(rgba.length);
  for (const [u, v, w, h, d] of babyBoxes) {
    for (const [x, y, fw, fh] of boxFaceRects([u, v], w, h, d)) {
      for (let row = y * scale; row < (y + fh) * scale; row++) {
        const start = (row * width + x * scale) * 4;
        for (let p = start; p < start + fw * scale * 4; p += 4) {
          const baseAlpha = rgba[p + 3];
          const overAlpha = outer?.rgba[p + 3] ?? 0;
          // Baby TGAs mark only the inner head and body, never the hat.
          const marked = !toBedrock && tga && (u === 3 || u === 16) && baseAlpha === 191;
          if ((baseAlpha && baseAlpha !== 255 && !marked) || (overAlpha && overAlpha !== 255)) {
            return skipped('Non-binary baby drowned material alpha cannot be transferred safely');
          }
          const destination = u === 35 && hat ? hat : primary;
          const source = outer && (u === 35 || (v === 16 && overAlpha)) ? outer.rgba : rgba;
          destination.set(source.subarray(p, p + 4), p);
          if (marked) destination[p + 3] = 255;
        }
      }
    }
  }
  const files = [{ path: target, bytes: (toBedrock ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, primary) }];
  if (hat) files.push({ path: companion, bytes: encodeRgbaToPngSync(width, height, hat) });
  return {
    files, merged: outer ? [companion] : undefined,
    warning: 'The two baby drowned head nets are separate. Only visible body and limb colors transfer. Covered artwork cannot be recovered',
  };
}
