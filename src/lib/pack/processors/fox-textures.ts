import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from './image';
import type { MobVersions } from './mob-sheets';
import type { TextureConversion } from './vanilla-entity-textures';

const java = 'assets/minecraft/textures/entity/fox/';
const bedrock = 'textures/entity/fox/';
const babies = new Set(['fox_baby', 'fox_sleep_baby', 'fox_snow_baby', 'fox_snow_sleep_baby']);

export function isFoxTexturePath(path: string, toBedrock: boolean): boolean {
  const lower = path.toLowerCase();
  return lower.startsWith(toBedrock ? java : bedrock) || (!toBedrock && /^textures\/entity\/fox\./.test(lower));
}

export function hasBedrockFoxModel(entries: Iterable<[string, Uint8Array]>): boolean {
  const isFoxId = (id: string) => id.split(':').some(name => /^geometry\.fox(?:\.|$)/i.test(name));
  for (const [path, bytes] of entries) {
    if (!/^(?:models|render_controllers)\/.+\.json$/i.test(path)) continue;
    if (/(?:^|[\/_.-])fox(?:[\/_.-]|$)/i.test(path)) return true;
    if (!path.toLowerCase().startsWith('models/')) continue;
    try {
      const data = parseJsonc(strFromU8(bytes)) as Record<string, unknown> | null;
      if (!data) continue;
      if (Object.keys(data).some(isFoxId)) return true;
      const modern = data['minecraft:geometry'];
      if (Array.isArray(modern) && modern.some(model =>
        typeof model?.description?.identifier === 'string' && isFoxId(model.description.identifier))) return true;
    } catch {
      // A malformed file outside the fox paths does not establish an override.
    }
  }
  return false;
}

type Point = readonly [number, number];
type Face = readonly [number, number, number, number];
type Image = NonNullable<ReturnType<typeof decodePngToRgbaSync>>;

// Standard unmirrored box net, in top/bottom/side/front/side/back order.
function boxFaces([u, v]: Point, w: number, h: number, d: number): Face[] {
  return [
    [u + d, v, w, d], [u + d + w, v, w, d],
    [u, v + d, d, h], [u + d, v + d, w, h],
    [u + d + w, v + d, d, h], [u + 2 * d + w, v + d, w, h],
  ];
}

function part(je: Point, be: Point, w: number, h: number, d: number) {
  const target = boxFaces(be, w, h, d);
  return boxFaces(je, w, h, d).map((source, index) => ({ je: source, be: target[index] }));
}

// Fixed Java 26.4 / Bedrock 1.26.70.3 adult face correspondence.
// Exact visible RGBA equality was checked on both Vanilla coat variants.
const sharedFaces = [
  ...part([8, 1], [0, 0], 2, 2, 1),                  // right ear
  ...part([15, 1], [22, 0], 2, 2, 1),                // left ear
  ...part([6, 18], [0, 24], 4, 2, 3),               // muzzle
  ...part([24, 15], [30, 15], 6, 11, 6),            // torso
  ...part([13, 24], [14, 24], 2, 6, 2),             // right legs
  ...part([4, 24], [22, 24], 2, 6, 2),              // left legs
  ...part([30, 0], [28, 0], 4, 9, 5),               // tail
];
const normalHead = part([1, 5], [0, 0], 8, 6, 6);
const sleepingHead = part([1, 5], [0, 12], 8, 6, 6);

function faceDifference(a: Image, b: Image, [x, y, w, h]: Face, scale: number) {
  let color = false;
  for (let row = y * scale; row < (y + h) * scale; row++) {
    for (let col = x * scale; col < (x + w) * scale; col++) {
      const offset = (row * a.width + col) * 4;
      if (a.rgba[offset + 3] !== b.rgba[offset + 3]) return 'alpha';
      if (a.rgba[offset + 3] === 0) continue;
      for (let c = 0; c < 3; c++) if (a.rgba[offset + c] !== b.rgba[offset + c]) color = true;
    }
  }
  return color ? 'color' : undefined;
}

function copyFace(source: Image, target: Image, [sx, sy, w, h]: Face, [tx, ty]: Face, scale: number): void {
  for (let row = 0; row < h * scale; row++) {
    const from = ((sy * scale + row) * source.width + sx * scale) * 4;
    const to = ((ty * scale + row) * target.width + tx * scale) * 4;
    target.rgba.set(source.rgba.subarray(from, from + w * scale * 4), to);
  }
}

function scaleFor(image: Image, width: number, height: number): number {
  const scale = image.width / width;
  return Number.isInteger(scale) && scale > 0 && image.height === height * scale ? scale : 0;
}

function resultFile(path: string, image: Image) {
  return { path, bytes: encodeRgbaToPngSync(image.width, image.height, image.rgba) };
}

function emptyAtlas(width: number, height: number): Image {
  return { width, height, rgba: new Uint8Array(width * height * 4) };
}

const skipped = (warning: string): TextureConversion => ({ files: [], warning });

export function createFoxTextureConverter(
  entries: Iterable<[string, Uint8Array]>,
  toBedrock: boolean,
  versions: MobVersions | undefined,
  customModel: (path: string) => boolean,
): (path: string) => TextureConversion {
  const snow = versions?.folders ? 'fox_snow' : 'snow_fox';
  const adultNames = [
    { normal: 'fox', sleep: 'fox_sleep', bedrock: 'fox' },
    { normal: snow, sleep: snow + '_sleep', bedrock: 'arctic_fox' },
  ];
  const inputs = new Map<string, { path: string; bytes: Uint8Array }[]>();
  for (const [path, bytes] of entries) {
    if (!isFoxTexturePath(path, toBedrock) || !/\.(?:png|tga)$/i.test(path)) continue;
    const stem = path.toLowerCase().replace(/\.(?:png|tga)$/, '');
    const files = inputs.get(stem) ?? [];
    files.push({ path, bytes });
    inputs.set(stem, files);
  }

  return (path) => {
    if (!versions?.since114) return skipped('Fox UV conversion requires Java 1.14+ and a verified Bedrock renderer');
    const root = toBedrock ? java : bedrock;
    const stem = path.toLowerCase().replace(/\.(?:png|tga)$/, '');
    if (!stem.startsWith(root) || stem === path.toLowerCase()) {
      return skipped('Unverified fox texture or companion layout');
    }
    const name = stem.slice(root.length);
    const sources = inputs.get(stem);
    if (sources?.length !== 1) return skipped('Multiple source files claim the same fox texture');
    if (customModel(path)) return skipped('Custom fox model uses this texture; vanilla UV conversion was skipped');
    const source = sources[0];
    const isTga = /\.tga$/i.test(source.path);
    if (toBedrock && isTga) return skipped('Java fox textures must be PNG');
    const image = isTga ? decodeTgaToRgba(source.bytes) : decodePngToRgbaSync(source.bytes);
    if (!image) return skipped('Invalid fox texture image');
    if (babies.has(name)) {
      if (!versions.folders || !versions.babies) return skipped('No separate baby fox sheet in this version pair');
      if (!scaleFor(image, 32, 32)) return skipped('Baby fox texture does not match the verified 32×32 atlas');
      const outputPath = (toBedrock ? bedrock : java) + name + '.png';
      return { files: [isTga ? resultFile(outputPath, image) : { path: outputPath, bytes: source.bytes }] };
    }
    if (toBedrock) {
      const variant = adultNames.find(v => v.normal === name);
      if (!variant) return skipped('Fox sleeping texture requires a matching normal atlas; other fox layouts are unverified');
      const sleepInputs = inputs.get(java + variant.sleep);
      if (sleepInputs?.length !== 1 || !/\.png$/i.test(sleepInputs[0].path) || customModel(sleepInputs[0].path)) {
        return skipped('Adult fox conversion requires one matching vanilla sleeping PNG');
      }
      const sleep = decodePngToRgbaSync(sleepInputs[0].bytes);
      const scale = scaleFor(image, 48, 32);
      if (!scale || !sleep || scaleFor(sleep, 48, 32) !== scale) {
        return skipped('Adult fox normal and sleeping PNGs must share a verified 48×32 scale');
      }
      if (64 * scale > MAX_IMAGE_DIMENSION || 64 * 32 * scale * scale > MAX_IMAGE_PIXELS) {
        return skipped('Combined fox atlas would exceed the supported image dimensions');
      }
      let warning: string | undefined;
      for (const face of sharedFaces) {
        const difference = faceDifference(image, sleep, face.je, scale);
        if (difference === 'alpha') return skipped('Normal and sleeping fox textures disagree on shared UV transparency');
        if (difference === 'color') warning = 'Shared Bedrock fox faces use the normal coat. Sleeping coat color differences were omitted';
      }
      const output = emptyAtlas(64 * scale, 32 * scale);
      for (const face of [...sharedFaces, ...normalHead]) copyFace(image, output, face.je, face.be, scale);
      for (const face of sleepingHead) copyFace(sleep, output, face.je, face.be, scale);
      return { files: [resultFile(bedrock + variant.bedrock + '.png', output)], merged: [sleepInputs[0].path], warning };
    }

    const variant = adultNames.find(v => v.bedrock === name);
    const scale = scaleFor(image, 64, 32);
    if (!variant || !scale) return skipped('Adult fox texture does not match a verified 64×32 Bedrock atlas');
    const normal = emptyAtlas(48 * scale, 32 * scale);
    const sleep = emptyAtlas(48 * scale, 32 * scale);
    for (const face of sharedFaces) {
      copyFace(image, normal, face.be, face.je, scale);
      copyFace(image, sleep, face.be, face.je, scale);
    }
    for (const face of normalHead) copyFace(image, normal, face.be, face.je, scale);
    for (const face of sleepingHead) copyFace(image, sleep, face.be, face.je, scale);
    return { files: [resultFile(java + variant.normal + '.png', normal), resultFile(java + variant.sleep + '.png', sleep)] };
  };
}
