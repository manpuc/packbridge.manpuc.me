import { decodeImageToRgba, encodeRgbaToPngSync, isValidPngHeader, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS, type DecodedRgbaImage } from './image';
import { HOTBAR_SLICE_MAPPINGS, type CropBox } from './gui';

export type GuiImage = { sourcePath: string; bytes: Uint8Array };
export type GuiSource = GuiImage & { maps?: Map<string, GuiImage> };
export type GuiPart = GuiSource & { box: CropBox; isPrimary?: boolean };
type Skip = (sourcePath: string, reason: string) => void;

export const guiMapPath = (path: string, suffix: string) => path.replace(/\.png$/, suffix + '.png');

function reject(input: GuiSource, skip: Skip, reason: string) {
  skip(input.sourcePath, reason);
  input.maps?.forEach(file => skip(file.sourcePath, reason));
}

// Copy bytes, including RGB at zero alpha. Neither rescale the sheet to the
// largest sprite nor blend a translucent replacement over its previous pixels.
function replace(area: DecodedRgbaImage, patch: DecodedRgbaImage, x: number, y: number) {
  const stride = patch.width * 4;
  for (let i = 0; i < patch.height; i++) {
    area.rgba.set(patch.rgba.subarray(i * stride, (i + 1) * stride), ((i + y) * area.width + x) * 4);
  }
}

async function readLayers(input: GuiSource, color: DecodedRgbaImage) {
  const layers = new Map([['', color]]);
  for (const [suffix, map] of input.maps ?? []) {
    const decoded = await decodeImageToRgba(map.bytes);
    if (!decoded || decoded.width !== color.width || decoded.height !== color.height) continue;
    layers.set(suffix, decoded);
  }
  return layers;
}

export async function patchGuiSheet(
  base: GuiSource | undefined, parts: GuiPart[], width: number, height: number, skip: Skip,
): Promise<Map<string, GuiImage>> {
  const result = new Map<string, GuiImage>();
  if (!base) {
    for (const part of parts) reject(part, skip, 'Missing base GUI sheet. A partial sheet would hide other controls');
    return result;
  }
  const decoded = await decodeImageToRgba(base.bytes);
  if (!decoded || decoded.width % width !== 0 || decoded.width / width !== decoded.height / height) {
    const reason = `Invalid GUI sheet. Expected a whole multiple of ${width}x${height}`;
    reject(base, skip, reason);
    for (const part of parts) reject(part, skip, reason);
    return result;
  }
  const scale = decoded.width / width;
  const layers = await readLayers(base, decoded);
  result.set('', base);
  base.maps?.forEach((file, suffix) => {
    if (layers.has(suffix)) result.set(suffix, file);
    else skip(file.sourcePath, 'GUI material size or encoding mismatches the base sheet');
  });
  let changed = false;
  const occupied = new Set<number>();
  for (const part of parts) {
    const { x, y, w, h } = part.box;
    if (part.isPrimary === false || occupied.has(y * width + x)) {
      reject(part, skip, 'Shared legacy GUI region. The primary state or the original sheet takes precedence');
      continue;
    }
    const patch = await decodeImageToRgba(part.bytes);
    if (!patch || patch.width !== w * scale || patch.height !== h * scale || x + w > width || y + h > height) {
      reject(part, skip, `Invalid GUI sprite size for the base sheet. Expected ${w * scale}x${h * scale}`);
      continue;
    }
    const updates = await readLayers(part, patch);
    if (layers.size !== 1 + (base.maps?.size ?? 0) || updates.size !== 1 + (part.maps?.size ?? 0) ||
        layers.size !== updates.size || [...layers.keys()].some(key => !updates.has(key))) {
      reject(part, skip, 'GUI material/PBR layers missing or mismatched. Kept the original region and its maps');
      continue;
    }
    for (const [suffix, layer] of layers) replace(layer, updates.get(suffix)!, x * scale, y * scale);
    occupied.add(y * width + x);
    changed = true;
  }
  for (const [suffix, image] of layers) {
    const file = result.get(suffix)!;
    if (changed || !isValidPngHeader(file.bytes)) {
      result.set(suffix, { sourcePath: file.sourcePath, bytes: encodeRgbaToPngSync(image.width, image.height, image.rgba) });
    }
  }
  return result;
}

// A hotbar is the one complete partition: two end caps and nine slots.
// Without the original sheet every physical column must be supplied.
export async function joinHotbar(parts: Map<string, GuiImage>, base: GuiImage | undefined, skip: Skip) {
  const entries = [...parts].map(([name, file]) => ({ ...file, box: HOTBAR_SLICE_MAPPINGS[name] }));
  const columns: DecodedRgbaImage[] = [];
  let width = 0;
  for (const name of Object.keys(HOTBAR_SLICE_MAPPINGS)) {
    const part = parts.get(name);
    const img = part && await decodeImageToRgba(part.bytes);
    if (!img || (columns.length && img.height !== columns[0].height) ||
        width + img.width > MAX_IMAGE_DIMENSION || (width + img.width) * img.height > MAX_IMAGE_PIXELS) break;
    columns.push(img);
    width += img.width;
  }
  const height = columns[0]?.height;
  const boxes = Object.values(HOTBAR_SLICE_MAPPINGS);
  const edge = (x: number) => Math.round(x * width / 182);
  if (columns.length !== boxes.length || columns.some((c, i) => c.width !== edge(boxes[i].x + boxes[i].w) - edge(boxes[i].x))) {
    if (base) return (await patchGuiSheet(base, entries, 182, 22, skip)).get('');
    for (const part of entries) skip(part.sourcePath, 'Incomplete or mismatched hotbar. Supply all nine slots and both end caps');
    return;
  }
  const image = { width, height, rgba: new Uint8Array(width * height * 4) };
  columns.forEach((c, i) => replace(image, c, edge(boxes[i].x), 0));
  return { sourcePath: entries[0].sourcePath, bytes: encodeRgbaToPngSync(width, height, image.rgba) };
}
