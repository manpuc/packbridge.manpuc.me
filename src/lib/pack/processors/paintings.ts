import { blitRgbaScaled, cropRgbaBox, type CropBox } from './gui';
import {
  decodeImageToRgbaSync, decodePngToRgbaSync, encodeRgbaToPngSync, getPngDimensions,
  MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS,
} from './image';

export const PAINTING_ATLAS = 'textures/painting/kz.png';
export const PAINTING_MAP_WARNING = 'Painting atlas materials and animations cannot be converted separately';
const folder = 'assets/minecraft/textures/painting/';

// The 21 separate images are diffuse textures even if a material also reads them.
const separate = new Set([
  'backyard', 'baroque', 'bouquet', 'cavebird', 'changing', 'cotan', 'dennis',
  'endboss', 'fern', 'finding', 'humble', 'lowmist', 'meditative', 'orb',
  'owlemons', 'passage', 'pond', 'prairie_ride', 'sunflowers', 'tides', 'unpacked',
].map(name => 'textures/painting/' + name + '.png'));

export function isBedrockPaintingColor(pngPath: string): boolean {
  return pngPath === PAINTING_ATLAS || separate.has(pngPath);
}

// Java 26.4 individual paintings matched against Bedrock 1.26.60 and 1.26.70
// kz.png. Rectangles use 16-texel tiles on a 16 x 16 grid. Other paintings
// have their own images in both editions and must bypass this table.
const frames = new Map<string, CropBox>();
for (const [x, y, w, h, row] of [
  [0, 0, 1, 1, 'kebab aztec alban aztec2 bomb plant wasteland'],
  [12, 0, 1, 1, 'back'],
  [0, 2, 2, 1, 'pool courbet sea sunset creebet'],
  [0, 4, 1, 2, 'wanderer graham'],
  [12, 4, 4, 3, 'skeleton'],
  [0, 6, 4, 2, 'fighters'],
  [12, 7, 4, 3, 'donkey_kong'],
  [0, 8, 2, 2, 'match bust stage void skull_and_roses wither'],
  [0, 10, 2, 2, 'earth wind fire water'],
  [0, 12, 4, 4, 'pointer pigscene burning_skull'],
] as const) {
  row.split(' ').forEach((name, i) => frames.set(folder + name + '.png', { x: x + w * i, y, w, h }));
}

export function isPackedPainting(path: string): boolean {
  return path.startsWith(folder) && frames.has(path.replace(/(?:_[ns])?\.(?:png|tga)(?:\.mcmeta)?$/, '.png'));
}

export function packPaintings(entries: Map<string, { bytes: Uint8Array }>): Uint8Array | string | null {
  // A partial atlas would make the user's missing paintings transparent.
  const back = entries.get(folder + 'back.png');
  const incomplete = 'A complete Bedrock painting atlas requires all 30 paintings and the back';
  if (entries.size !== frames.size || !back) return incomplete;
  const tile = getPngDimensions(back.bytes)?.width;
  if (!tile) return null;
  if (tile % 16 !== 0) return 'Invalid painting back size';
  const size = tile * 16;
  if (size > MAX_IMAGE_DIMENSION || size * size > MAX_IMAGE_PIXELS) return 'Painting atlas exceeds the image size limit';
  const rgba = new Uint8Array(size * size * 4);
  for (const [path, box] of frames) {
    const bytes = entries.get(path)?.bytes;
    if (!bytes) return incomplete;
    const dims = getPngDimensions(bytes);
    if (!dims) return null;
    if (dims.width !== box.w * tile || dims.height !== box.h * tile) {
      return 'Paintings must use one consistent integer scale and the original aspect ratios';
    }
    const img = decodePngToRgbaSync(bytes);
    if (!img) return null;
    const repeat = path === folder + 'back.png' ? 4 : 1;
    for (let y = 0; y < repeat; y++) for (let x = 0; x < repeat; x++) {
      blitRgbaScaled(rgba, size, size, img, (box.x + x) * tile, (box.y + y) * tile, img.width, img.height);
    }
  }
  return encodeRgbaToPngSync(size, size, rgba);
}

export function unpackPaintings(bytes: Uint8Array) {
  const sheet = decodeImageToRgbaSync(bytes);
  if (!sheet || sheet.width !== sheet.height || sheet.width % 256 !== 0) return null;
  const tile = sheet.width / 16;
  const files: Record<string, Uint8Array> = {};
  let warning: string | undefined;
  for (const [path, box] of frames) {
    const part = cropRgbaBox(sheet, box, tile);
    if (path === folder + 'back.png') {
      for (let i = 1; i < 16; i++) {
        const other = cropRgbaBox(sheet, { ...box, x: box.x + i % 4, y: box.y + Math.floor(i / 4) }, tile);
        if (part.rgba.some((value, j) => value !== other.rgba[j])) {
          warning = 'Painting back tiles differ; kept the fronts and omitted the ambiguous Java back';
          break;
        }
      }
      if (warning) continue;
    }
    files[path] = encodeRgbaToPngSync(part.width, part.height, part.rgba);
  }
  return { files, warning };
}
