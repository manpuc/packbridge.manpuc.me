import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './image';
import type { TextureConversion } from './vanilla-entity-textures';

const javaTextures = 'assets/minecraft/textures/';
const bedrockItems = 'textures/items/';
const bedrockArmor = 'textures/models/armor/';
const leatherItems = /^leather_(helmet|chestplate|leggings|boots|horse_armor)$/;
export const JAVA_LEATHER_ICON = /^assets\/minecraft\/textures\/item\/leather_(?:helmet|chestplate|leggings|boots)(?:_overlay)?\.png$/;

interface LeatherTexture {
  javaStem: string;
  bedrockStem: string;
  width: number;
  height: number;
  fixedColorAlpha: number;
}

function leatherTexture(path: string, toBedrock: boolean): LeatherTexture | undefined {
  const stem = path.replace(/\.(?:png|tga)$/i, '');
  if (stem === path) return;
  const baseStem = toBedrock ? stem.replace(/_overlay$/, '') : stem;
  const item = baseStem.slice((toBedrock ? javaTextures + 'item/' : bedrockItems).length);
  if (baseStem === (toBedrock ? javaTextures + 'item/' : bedrockItems) + item && leatherItems.test(item)) {
    return { javaStem: javaTextures + 'item/' + item, bedrockStem: bedrockItems + item, width: 16, height: 16, fixedColorAlpha: 3 };
  }
  for (const [i, slot] of ['humanoid', 'humanoid_leggings'].entries()) {
    const javaStem = javaTextures + 'entity/equipment/' + slot + '/leather';
    const bedrockStem = bedrockArmor + 'leather_' + (i + 1);
    if (baseStem === (toBedrock ? javaStem : bedrockStem)) {
      return { javaStem, bedrockStem, width: 64, height: 32, fixedColorAlpha: 1 };
    }
  }
}

/** Dye/display conventions inspected in the 26.4 and 1.26.70 vanilla sheets. */
export function convertLeatherTexture(
  path: string,
  bytes: Uint8Array,
  toBedrock: boolean,
  readPeer: (path: string) => Uint8Array | undefined,
): TextureConversion | undefined {
  const info = leatherTexture(path, toBedrock);
  if (!info) return;
  return toBedrock ? mergeLeatherLayers(path, bytes, info, readPeer) : splitLeatherLayers(path, bytes, info);
}

function mergeLeatherLayers(
  path: string,
  bytes: Uint8Array,
  info: LeatherTexture,
  readPeer: (path: string) => Uint8Array | undefined,
): TextureConversion {
  const overlayPath = info.javaStem + '_overlay.png';
  if (path === overlayPath) return { files: [], warning: 'Leather overlay requires the matching dyeable base texture' };
  const overlayBytes = readPeer(overlayPath);
  const target = info.bedrockStem;
  const pngOutput = { path: target + '.png', bytes };
  if (!overlayBytes) return { files: [pngOutput] };

  const base = decodePngToRgbaSync(bytes);
  const overlay = decodePngToRgbaSync(overlayBytes);
  if (!base || !overlay || base.width % info.width !== 0 || base.height !== base.width / info.width * info.height ||
      base.width !== overlay.width || base.height !== overlay.height) {
    return { files: [pngOutput], warning: 'Leather overlay dimensions or format do not match the base; base preserved' };
  }

  const combined = base.rgba.slice();
  const icon = JAVA_LEATHER_ICON.test(path);
  let fixedPixels = false;
  let partial = false;
  for (let i = 0; i < combined.length; i += 4) {
    const dye = base.rgba[i + 3];
    const fixed = overlay.rgba[i + 3];
    if (fixed !== 0) fixedPixels = true;
    if (fixed === 255) {
      combined.set(overlay.rgba.subarray(i, i + 3), i);
      combined[i + 3] = info.fixedColorAlpha;
      // An opaque icon detail completely hides the base alpha at this pixel.
      if (icon) continue;
    }
    if ((dye !== 0 && dye !== 255) || (fixed !== 0 && fixed !== 255)) partial = true;
  }
  if (!fixedPixels) return { files: [pngOutput], merged: [overlayPath] };
  if (partial) {
    // The same Bedrock alpha byte encodes tint membership. Keep visible RGB/opacity
    // as a flattened PNG when the source needs two independent alpha layers.
    for (let i = 0; i < combined.length; i += 4) {
      const over = overlay.rgba[i + 3] / 255;
      const behind = base.rgba[i + 3] / 255 * (1 - over);
      const opacity = over + behind;
      for (let channel = 0; channel < 3 && opacity > 0; channel++) {
        combined[i + channel] = Math.round((overlay.rgba[i + channel] * over + base.rgba[i + channel] * behind) / opacity);
      }
      combined[i + 3] = Math.round(opacity * 255);
    }
    return {
      files: [{ path: target + '.png', bytes: encodeRgbaToPngSync(base.width, base.height, combined) }],
      merged: [overlayPath],
      warning: 'Partially transparent leather layers were composited; the Bedrock tint mask could not be preserved',
    };
  }
  return {
    files: [{ path: target + '.tga', bytes: encodeRgbaToTgaSync(base.width, base.height, combined) }],
    merged: [overlayPath],
  };
}

function splitLeatherLayers(path: string, bytes: Uint8Array, info: LeatherTexture): TextureConversion {
  const tga = /\.tga$/i.test(path);
  const image = tga ? decodeTgaToRgba(bytes) : decodePngToRgbaSync(bytes);
  if (!image) return { files: [], warning: 'Invalid leather texture' };
  const { width, height, rgba } = image;
  const overlay = new Uint8Array(rgba.length);
  const base = rgba.slice();
  let warning: string | undefined;
  const matchesSize = width % info.width === 0 && height === width / info.width * info.height;
  const usesMask = tga && matchesSize &&
    rgba.every((alpha, i) => i % 4 !== 3 || alpha === 0 || alpha === 255 || alpha === info.fixedColorAlpha);
  if (usesMask) {
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] === info.fixedColorAlpha) {
        overlay.set(rgba.subarray(i, i + 3), i);
        overlay[i + 3] = 255;
        base[i + 3] = 0;
      } else if (rgba[i + 3] === 255 && (rgba[i] !== rgba[i + 1] || rgba[i] !== rgba[i + 2])) {
        warning = 'Opaque leather colors were preserved in the base; the texture does not identify whether they are fixed colors';
      }
    }
  } else if (tga || !matchesSize || info.bedrockStem !== bedrockItems + 'leather_chestplate' ||
             rgba.some((c, i) => i % 4 === 0 && rgba[i + 3] > 0 && (c !== rgba[i + 1] || c !== rgba[i + 2]))) {
    warning = 'Leather source has no verified tint mask; RGBA was retained in the base and the overlay is transparent';
  }
  return {
    files: [
      { path: info.javaStem + '.png', bytes: tga ? encodeRgbaToPngSync(width, height, base) : bytes },
      { path: info.javaStem + '_overlay.png', bytes: encodeRgbaToPngSync(width, height, overlay) },
    ],
    warning,
  };
}
