import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { isSafePath } from '../security';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './image';
import { ARMOR_SLOTS } from './items';
import { resolveJavaTextureVar } from './models';
import type { TextureConversion } from './vanilla-entity-textures';

const javaTextures = 'assets/minecraft/textures/';
const bedrockItems = 'textures/items/';
const bedrockArmor = 'textures/models/armor/';
const leatherItems = new Set([...ARMOR_SLOTS, 'horse_armor'].map(slot => 'leather_' + slot));

export function isJavaLeatherIcon(path: string): boolean {
  const match = /^assets\/minecraft\/textures\/item\/leather_([a-z]+)(?:_overlay)?\.(?:png|tga)$/i.exec(path);
  return !!match && ARMOR_SLOTS.includes(match[1]);
}

function readIconJson(bytes: Uint8Array) {
  // Match the pack metadata budget even when 3D model conversion is disabled.
  if (bytes.length > 2 * 1024 * 1024) return;
  try {
    return parseJsonc(strFromU8(bytes)) as Record<string, any> | null;
  } catch {
    return;
  }
}

// Retain explicitly bound layers before earlier ZIP entries are released.
export function getJavaLeatherOverlays(read: (path: string) => Uint8Array | undefined) {
  const overrides = new Map<string, Uint8Array | undefined>();
  const parent = read('assets/minecraft/models/item/generated.json');
  if (parent) {
    const generated = readIconJson(parent);
    if (generated?.parent !== 'builtin/generated' || generated.textures || generated.elements) return overrides;
  }
  for (const slot of ARMOR_SLOTS) {
    const icon = 'item/leather_' + slot;
    const bytes = read('assets/minecraft/models/' + icon + '.json');
    if (!bytes || !read(javaTextures + icon + '.png')) continue;
    const item = read('assets/minecraft/items/leather_' + slot + '.json');
    if (item) {
      const model = readIconJson(item)?.model;
      const plain = model?.type === 'minecraft:select' && model.property === 'minecraft:trim_material'
        ? model.fallback : model;
      if (plain?.type !== 'minecraft:model' || plain.model !== 'minecraft:' + icon ||
          !Array.isArray(plain.tints) || plain.tints.length !== 1 || plain.tints[0]?.type !== 'minecraft:dye') continue;
    }
    const model = readIconJson(bytes);
    const layers = model?.textures;
    if ((model?.parent !== 'minecraft:item/generated' && model?.parent !== 'item/generated') ||
        model.elements || typeof layers?.layer0 !== 'string' || layers.layer2 !== undefined ||
        resolveJavaTextureVar(layers.layer0, layers).replace(/^minecraft:/, '') !== icon) continue;
    const sibling = javaTextures + icon + '_overlay.png';
    if (layers.layer1 === undefined) {
      overrides.set(sibling, undefined);
    } else if (typeof layers.layer1 === 'string') {
      const ref = resolveJavaTextureVar(layers.layer1, layers).replace(/^minecraft:/, '');
      if (!/^item\/[a-z0-9_./-]+$/.test(ref) || !isSafePath(ref) || ref === icon + '_overlay') continue;
      const overlay = read(javaTextures + ref + '.png');
      if (overlay) overrides.set(sibling, overlay);
    }
  }
  return overrides;
}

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
  if (baseStem === (toBedrock ? javaTextures + 'item/' : bedrockItems) + item && leatherItems.has(item)) {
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
  const icon = isJavaLeatherIcon(path);
  if (path === overlayPath || (icon && path.startsWith(info.javaStem + '_overlay.'))) {
    return { files: [], warning: 'Leather overlay requires the matching dyeable base texture' };
  }
  const basePath = info.javaStem + '.png';
  if (icon && path !== basePath && (!/\.png$/i.test(path) || readPeer(basePath))) {
    return { files: [], warning: 'Expected the Java leather icon at ' + basePath };
  }
  const overlayBytes = readPeer(overlayPath);
  const target = info.bedrockStem;
  const base = icon || overlayBytes ? decodePngToRgbaSync(bytes) : undefined;
  if (icon && !base) return { files: [], warning: 'Invalid Java leather icon PNG' };
  // Bedrock color layers require RGB(A). Expand grayscale (IHDR 0/4) only when lossless at 8 bits.
  const pngOutput = () => ({
    path: target + '.png',
    bytes: icon && base && bytes[24] <= 8 && (bytes[25] === 0 || bytes[25] === 4)
      ? encodeRgbaToPngSync(base.width, base.height, base.rgba) : bytes,
  });
  if (!overlayBytes) return { files: [pngOutput()] };

  const overlay = decodePngToRgbaSync(overlayBytes);
  if (!base || !overlay || base.width % info.width !== 0 || base.height !== base.width / info.width * info.height ||
      base.width !== overlay.width || base.height !== overlay.height) {
    return { files: [pngOutput()], warning: 'Leather overlay dimensions or format do not match the base; base preserved' };
  }

  const combined = base.rgba.slice();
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
  if (!fixedPixels) return { files: [pngOutput()], merged: [overlayPath] };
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
