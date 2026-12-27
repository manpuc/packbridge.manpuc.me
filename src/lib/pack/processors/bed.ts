import { strFromU8 } from 'fflate';
import { MAX_PACK_METADATA_BYTES } from '../pack-input';
import type { JavaVersion } from '../versions';
import { decodePngToRgbaSync, encodeRgbaToPngSync } from './image';

const SHEET = /^(?:assets\/minecraft\/)?textures\/entity\/bed\/(white|orange|magenta|light_blue|yellow|lime|pink|gray|silver|light_gray|cyan|purple|blue|brown|green|red|black)\.(?:png|tga)$/;
const BEDROCK_SHEETS = new Set([
  '1.12.0', '1.14.0', '1.16.0', '1.18.0', '1.19.0', '1.20.0', '1.20.50',
  '1.20.80', '1.21.0', '1.21.50', '1.26.50', '1.26.60', '1.26.70',
]);

export function usesBedSheet(version?: JavaVersion) {
  // 1.11 shares format 3 with 1.12. 26.2 switched to separate block faces.
  return version?.id === '1.12.2' || !!version && version.packFormat >= 4 && version.packFormat <= 84;
}

export function javaBedPath(path: string, target: JavaVersion) {
  if (!usesBedSheet(target)) return path;
  return path.replace(/^assets\/minecraft\/textures\/entity\/bed\/(?:silver|light_gray)(?=(?:_[ns])?\.(?:png|tga)(?:\.mcmeta)?$)/,
    'assets/minecraft/textures/entity/bed/' + (target.id === '1.12.2' ? 'silver' : 'light_gray'));
}

export function isBedSheet(path: string) {
  return SHEET.test(path);
}

const UNKNOWN_BE = 'Bed sheet preserved. Bedrock geometry unverified for this version';

export function unverifiedBedrockBed(id?: string) {
  return !id || !BEDROCK_SHEETS.has(id) ? UNKNOWN_BE : undefined;
}

// Block entities are independent of mob Beta. Use only active overlay/subpack files.
export function planBedSheets(files: Iterable<[string, Uint8Array]>, sourceJava: JavaVersion | undefined,
  targetJava: JavaVersion, bedrockId: string | undefined, fromJava: boolean, crossEdition: boolean) {
  const java = fromJava ? sourceJava : targetJava;
  const silver = !fromJava || java?.id === '1.12.2';
  const base = (fromJava ? 'assets/minecraft/' : '') + 'textures/entity/bed/';
  const active = base + (silver ? 'silver' : 'light_gray');
  const other = base + (silver ? 'light_gray' : 'silver');
  let hasActive = false;
  let warning = !usesBedSheet(java)
    ? 'Bed sheet preserved. Java before 1.12 and from 26.2 needs separate block faces'
    : crossEdition ? unverifiedBedrockBed(bedrockId) : undefined;
  for (const [path, bytes] of files) {
    if (path === active + '.png' || !fromJava && path === active + '.tga') hasActive = true;
    if (/\/cem\/bed(?:[._]|[0-9])|^(?:entity\/bed\.entity|models\/entity\/bed(?:\.geo)?)\.json$/i.test(path) ||
        /^models\/(?:mobs|entity\/.*)\.json$/i.test(path) &&
        (bytes.length > MAX_PACK_METADATA_BYTES || /"geometry\.bed"/i.test(strFromU8(bytes)))) {
      warning = 'Bed sheet preserved. Supplied bed model or binding needs a separate UV check';
    }
  }
  return {
    warning,
    shadowed: (path: string) => hasActive && !warning && path.startsWith(other) &&
      /^(?:(?:_(?:[ns]|mers?|normal|heightmap))?\.(?:png|tga)(?:\.mcmeta)?|\.texture_set\.json)$/.test(path.slice(other.length)),
    inactive: (path: string) => path.startsWith(other + '.'),
  };
}

// Net order: -Y, +Y, -X, -Z, +X, +Z. See docs/bed-sheets.md for the coordinate frames.
const FACE = [[3, 0], [6, 0], [0, 3], [3, 3], [6, 3], [9, 3]];
// After the Java leg's X quarter-turn: Bedrock face, CCW turns after optional horizontal reflection.
const SIDES = [[2, 1, false], [1, 2, true], [4, 3, false], [0, 2, false]] as const;

export function alignBedSheet(png: Uint8Array, toBedrock: boolean, material?: 'normal' | 'specular') {
  const image = png[24] !== 16 && decodePngToRgbaSync(png);
  if (!image || image.width !== image.height || image.width % 64 !== 0) return null;
  const { width, rgba } = image;
  const s = width / 64;

  // The four optional Bedrock support rails have no corresponding Java faces.
  // Their pixels are transparent in the standard sheets. Alpha on material maps is data.
  if (!toBedrock && !material) {
    for (const [u, v, w, h] of [[38, 2, 10, 1], [38, 38, 10, 1], [44, 6, 1, 26], [52, 6, 1, 26]]) {
      for (let y = 0; y < (3 + h) * s; y++) {
        const inset = y < 3 * s ? 3 : 0;
        for (let x = (u + inset) * s; x < (u + 6 + 2 * w - inset) * s; x++) {
          if (rgba[4 * ((v * s + y) * width + x) + 3]) return null;
        }
      }
    }
  }

  // Keep unused material channels intact: padding must not introduce relief on a flat height map.
  const result = material ? rgba.slice() : new Uint8Array(rgba.length);
  const pixel = (u: number, v: number) => (v * width + u) * 4;
  // Both long sides, top and underside form a single 44-wide strip.
  for (const [x, beY, jeY, w, h] of [[6, 0, 0, 16, 6], [0, 6, 6, 44, 16], [22, 0, 22, 16, 6], [0, 22, 28, 44, 16]]) {
    for (let y = 0; y < h * s; y++) {
      const src = pixel(x * s, (toBedrock ? jeY : beY) * s + y);
      const dst = pixel(x * s, (toBedrock ? beY : jeY) * s + y);
      result.set(rgba.subarray(src, src + w * s * 4), dst);
    }
  }

  const last = 3 * s - 1;
  for (const [leg, bx, by, z] of [[0, 0, 44, 0], [1, 0, 38, 1], [2, 12, 44, 3], [3, 12, 38, 2]]) {
    for (let face = 0; face < 6; face++) {
      const [beFace, turns, flip] = face < 2
        ? [face === 0 ? 3 : 5, z, face === 1] as const
        : SIDES[(face - 2 + 4 - z) % 4];
      const [ju, jv] = FACE[face];
      const [bu, bv] = FACE[beFace];
      for (let y = 0; y <= last; y++) for (let x = 0; x <= last; x++) {
        let u = x, v = y;
        for (let r = 0; r < turns; r++) [u, v] = [last - v, u];
        const j = pixel((50 + ju) * s + x, (6 * leg + jv) * s + y);
        const b = pixel((bx + bu) * s + (flip ? last - u : u), (by + bv) * s + v);
        const src = toBedrock ? j : b;
        const dst = toBedrock ? b : j;
        result.set(rgba.subarray(src, src + 4), dst);
        if (material === 'normal') {
          // Tangent XY follows the same signed permutation as the face coordinates.
          let nx = rgba[src], ny = rgba[src + 1];
          if (flip && !toBedrock) nx = 255 - nx;
          for (let r = 0; r < turns; r++) [nx, ny] = toBedrock ? [255 - ny, nx] : [ny, 255 - nx];
          result[dst] = flip && toBedrock ? 255 - nx : nx;
          result[dst + 1] = ny;
        }
      }
    }
  }
  return encodeRgbaToPngSync(width, width, result);
}
