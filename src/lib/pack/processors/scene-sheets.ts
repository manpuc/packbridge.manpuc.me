import { strFromU8 } from 'fflate';
import type { JavaVersion } from '../versions';
import { PARTICLES, PARTICLE_SHEET, emitterOverrides, fishingHook, particleCells, type Cell } from './particle-cells';
import { blitRgbaScaled, cropRgbaBox } from './gui';
import {
  decodeImageToRgbaSync, decodePngToRgbaSync, encodeRgbaToPngSync, getPngDimensions, isValidPngHeader,
  MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS, type DecodedRgbaImage,
} from './image';

type Change = { files: Record<string, Uint8Array>; warning?: string; keep?: boolean } | { mergedInto: string } | { hold: string };
const java = 'assets/minecraft/';
const environment = 'textures/environment/';
const celestials = environment + 'celestial/';
const atlas = java + 'atlases/celestials.json';
// Phase index, not the translated quarter name. Java 1.21.11 (pack 75) split the 4×2 sheet.
const phases = [
  'full_moon', 'waning_gibbous', 'third_quarter', 'waning_crescent',
  'new_moon', 'waxing_crescent', 'first_quarter', 'waxing_gibbous',
].map((name, i) => ({ name: celestials + 'moon/' + name, x: i % 4, y: Math.floor(i / 4), w: 1, h: 1 }));
const moon = environment + 'moon_phases';
export const SCENE_MATERIAL_WARNING = 'Sky or particle material has no verified target layout';
const collision = 'Kept the explicitly supplied target sprite and its own attachments';
const missingMoon = 'Moon phases require eight square images of one size. No missing artwork was invented';
const missingParticles = 'Particle sheet needs every referenced slot at one scale. Missing artwork cannot be inferred';
const partialParticles = 'Particle sheet partially mapped. Check other slots, shared colors, tint and effect timing in game';
const legacyParticles = 'Pre-1.13 particle layout inferred from the old 128-grid migration. Check the result in game';
const staticOnly = 'Custom atlas or animated sheet. Static sprite coordinates cannot be assumed';
const bedrockSheet = 'Bedrock moon mapped by phase index. Check phase orientation and shader effects in game';
const slot = /(?:_(?:n|s|normal|mers?|heightmap)(?:_weak)?)?\.(?:png|tga)(?:\.mcmeta)?$|\.texture_set\.json(?:\.json)?$/;

function standardDirectory(bytes: Uint8Array | undefined, source: string): boolean {
  if (!bytes) return true;
  try {
    const { sources } = JSON.parse(strFromU8(bytes));
    const spec = sources?.[0];
    return Array.isArray(sources) && sources.length === 1 &&
      (spec.type === 'directory' || spec.type === 'minecraft:directory') &&
      spec.source === source && spec.prefix === '';
  } catch { return false; }
}

function png(img: DecodedRgbaImage) {
  return encodeRgbaToPngSync(img.width, img.height, img.rgba);
}

type Edition = Pick<JavaVersion, 'id' | 'packFormat'> | string;
const isVerifiedBedrock = (v: Edition) => typeof v !== 'string' || /^1\.(?:12\.0|14\.0|16\.(?:0|200)|18\.0|19\.0|20\.(?:0|40|50|60|80)|21\.(?:0|40|50)|26\.(?:40|50|60|70))$/.test(v);
const flash = (v: Edition) => typeof v === 'string' ? /^1\.26\.(?:40|50|60|70)$/.test(v) : v.packFormat >= 69;
// 1.13 and 1.14 both use Java format 4, but only 1.13 uses a 256-pixel sheet.
const grid = (v: Edition) => typeof v === 'string' || v.packFormat <= 3 ? 128 : v.id === '1.13.0' ? 256 : 0;

// Use the actual Bedrock ID, never the nearest table selected for mapping.
export function planSceneSheets(files: Iterable<[string, Uint8Array]>, source: Edition, target: Edition) {
  const plan = new Map<string, Change>();
  const fromJava = typeof source !== 'string', toJava = typeof target !== 'string';
  if (fromJava ? toJava && source.id === target.id : source === target) return plan;
  const srcFormat = fromJava ? source.packFormat : 0;
  const dstFormat = toJava ? target.packFormat : 0;
  const srcAtlas = srcFormat >= 75, dstAtlas = dstFormat >= 75;
  const src = fromJava ? java : '', dst = toJava ? java : '';
  const verified = isVerifiedBedrock(source) && isVerifiedBedrock(target);
  const srcGrid = grid(source), dstGrid = grid(target);
  const moveHook = !srcGrid && !dstGrid && fishingHook(srcFormat) !== fishingHook(dstFormat);
  const crossHook = fromJava === toJava ? undefined : fromJava ? fishingHook(srcFormat) : 'textures/entity/fishhook';
  const otherSun = !fromJava && (toJava || !flash(target) && flash(source));
  const sky = srcAtlas !== dstAtlas || flash(source) !== flash(target) || otherSun;
  if (!sky && srcGrid === dstGrid && !moveHook && !crossHook) return plan;
  const input = new Map<string, Uint8Array>();
  const particleAtlas = java + 'atlases/particles.json';
  for (const [path, bytes] of files) {
    if (path === atlas || path === particleAtlas || path.startsWith(src + environment) ||
        path.startsWith(src + PARTICLES) || path.startsWith(src + 'textures/entity/fish')) input.set(path, bytes);
    if (!fromJava && !dstGrid && path.startsWith('particles/') && path.endsWith('.json')) input.set(path, bytes);
    if (!srcGrid && dstGrid && path.startsWith(java + 'particles/') && path.endsWith('.json')) {
      plan.set(path, { hold: 'Target does not load individual Java particle definitions' });
    }
  }
  if (!input.size) return plan;
  const groups = new Map<string, string[]>();
  for (const name of input.keys()) {
    // sga_n and sga_s are glyphs, not the normal/specular map of "sga".
    const glyph = /\/sga_[ns]\.png(?:\.mcmeta)?$/.test(name);
    const stem = name.replace(glyph ? /\.png(?:\.mcmeta)?$/ : slot, '');
    if (stem === name) continue;
    if (!groups.has(stem)) groups.set(stem, []);
    groups.get(stem)!.push(name);
  }
  const customSky = !standardDirectory(input.get(atlas), 'environment/celestial');
  const customParticles = !standardDirectory(input.get(particleAtlas), 'particle');

  // Bind a companion only to its winning color. Hold every other candidate
  // unless it has a verified destination below, irrespective of ZIP order.
  function family(key: string) {
    const stem = src + key;
    const keys = groups.get(stem) ?? [];
    const hold = (reason: string) => { for (const p of keys) plan.set(p, { hold: reason }); };
    const pngPath = keys.find(p => p === stem + '.png');
    const tga = !fromJava ? keys.find(p => p === stem + '.tga') : undefined;
    const color = tga && (!pngPath || !decodePngToRgbaSync(input.get(pngPath)!)) ? tga : pngPath;
    const material = keys.some(p => p.includes('.texture_set.'));
    const animated = !!color && input.has(color + '.mcmeta');
    const particle = !key.startsWith(environment);
    const custom = particle ? customParticles : customSky;
    const blocked = material ? SCENE_MATERIAL_WARNING : custom ? staticOnly :
      !verified ? 'Unverified Bedrock ' + (particle ? 'particle' : 'sky') + ' layout' : undefined;
    hold(blocked ?? 'Missing or superseded sprite or incompatible companion');
    return { stem, keys, hold, color, blocked, animated };
  }

  // Never attach an orphan setting or material to a newly generated color.
  function explicitTarget(name: string) {
    if (input.has(src + name + '.png')) return true;
    if (fromJava && toJava) family(name).hold('No matching target color for this companion');
    return false;
  }

  function move(name: string, targetName: string | undefined) {
    const f = family(name);
    if (!f.keys.length || f.blocked) return;
    if (!targetName) { f.hold('No verified end_flash texture slot in this target'); return; }
    if (explicitTarget(targetName)) { f.hold(collision); return; }
    if (!f.color) return;
    if (!toJava && f.animated) { f.hold(staticOnly); return; }
    const bytes = input.get(f.color)!;
    const image = decodeImageToRgbaSync(bytes);
    if (!image) { f.hold('Invalid scene image'); return; }
    plan.set(f.color, { files: { [dst + targetName + '.png']: isValidPngHeader(bytes) ? bytes : png(image) } });
    if (!fromJava || !toJava) return;
    for (const p of f.keys) {
      const suffix = p.slice(f.stem.length);
      if (!/^(?:_[ns]\.png(?:\.mcmeta)?|\.png\.mcmeta)$/.test(suffix)) continue;
      const size = getPngDimensions(input.get(p.replace(/\.mcmeta$/, '')) ?? new Uint8Array());
      if (size?.width !== image.width || size.height !== image.height) continue;
      plan.set(p, { files: { [dst + targetName + suffix]: input.get(p)! } });
    }
  }

  function extract(sheetName: string, cols: number, rows: number, cells: Cell[], warning?: string) {
    const f = family(sheetName);
    if (!f.color || f.blocked) return;
    if (f.animated) { f.hold(sheetName + ': ' + staticOnly); return; }
    const img = decodeImageToRgbaSync(input.get(f.color)!);
    const scale = img ? img.width / cols : 0;
    if (!img || !Number.isInteger(scale) || img.height !== rows * scale) {
      f.hold(sheetName + ': expected an integer multiple of ' + cols + ' by ' + rows); return;
    }
    for (const p of f.keys) {
      const suffix = p.slice(f.stem.length);
      if (p !== f.color && (!fromJava || !toJava || !/^_[ns]\.png$/.test(suffix))) continue;
      if (input.has(p + '.mcmeta')) continue;
      const layer = p === f.color ? '' : suffix.slice(0, -4);
      const sheet = layer ? decodeImageToRgbaSync(input.get(p)!) : img;
      if (sheet?.width !== img.width || sheet.height !== img.height) continue;
      const outputs: Record<string, Uint8Array> = {};
      let kept = false;
      for (const cell of cells) {
        if (src + cell.name !== f.stem && explicitTarget(cell.name)) { kept = true; continue; }
        outputs[dst + cell.name + layer + '.png'] = png(cropRgbaBox(sheet, cell, scale));
      }
      const reason = kept ? collision : warning;
      if (Object.keys(outputs).length) {
        plan.set(p, { files: outputs, keep: kept || !!warning && sheetName === PARTICLE_SHEET, warning: reason });
      } else plan.set(p, { hold: kept ? collision : partialParticles });
    }
  }

  // Never turn an incomplete set into a transparent replacement for the
  // whole base-game sheet. Companion layers must pass the same test.
  function assemble(sheet: string, cols: number, rows: number, cells: Cell[], warning?: string) {
    const slots = cells.map(cell => family(cell.name));
    if (!slots.some(f => f.keys.length)) return;
    const reason = slots.find(f => f.blocked)?.blocked ??
      (explicitTarget(sheet) ? collision : slots.some(f => f.animated) ? sheet + ': ' + staticOnly : undefined);
    if (reason) { for (const f of slots) f.hold(reason); return; }
    let scale = 0;
    for (const suffix of toJava ? ['.png', '_n.png', '_s.png'] : ['.png']) {
      const paths = slots.map(f => f.stem + suffix);
      if (scale && paths.some(p => input.has(p + '.mcmeta'))) continue;
      const size = (getPngDimensions(input.get(paths[0]) ?? new Uint8Array())?.width ?? 0) / cells[0].w;
      const w = cols * size, h = rows * size;
      const good = size > 0 && Number.isInteger(size) && (!scale || scale === size) &&
        Math.max(w, h) <= MAX_IMAGE_DIMENSION && w * h <= MAX_IMAGE_PIXELS && paths.every((p, i) => {
          const dims = getPngDimensions(input.get(p) ?? new Uint8Array());
          return dims?.width === size * cells[i].w && dims.height === size * cells[i].h;
        });
      const data = good ? new Uint8Array(w * h * 4) : undefined;
      if (!data || !paths.every((p, i) => {
        const img = decodeImageToRgbaSync(input.get(p)!);
        if (!img) return false;
        const cell = cells[i];
        blitRgbaScaled(data, w, h, img, cell.x * size, cell.y * size, img.width, img.height);
        return true;
      })) {
        if (!scale) { for (const f of slots) f.hold(sheet === moon ? missingMoon : missingParticles); break; }
        continue;
      }
      scale = size;
      const out = dst + sheet + suffix;
      plan.set(paths[0], { files: { [out]: encodeRgbaToPngSync(w, h, data) }, warning });
      for (const p of paths.slice(1)) plan.set(p, { mergedInto: out });
    }
  }

  if (srcAtlas && !dstAtlas && input.has(atlas)) {
    plan.set(atlas, { hold: customSky ? staticOnly : 'Target uses direct sky textures instead of the celestial atlas' });
  }
  if (otherSun) family(environment + 'sun_vv').hold('Vibrant Visuals has its own sun. It must not replace the normal sun');
  const dir = srcAtlas ? celestials : environment, next = dstAtlas ? celestials : environment;
  if (srcAtlas !== dstAtlas || flash(source) && !flash(target)) move(dir + 'end_flash', flash(target) ? next + 'end_flash' : undefined);
  if (srcAtlas !== dstAtlas) {
    move(dir + 'sun', next + 'sun');
    if (dstAtlas) extract(moon, 4, 2, phases, fromJava ? undefined : bedrockSheet);
    else assemble(moon, 4, 2, phases, toJava ? undefined : bedrockSheet);
  }

  if (moveHook) move(fishingHook(srcFormat), fishingHook(dstFormat));
  // Bedrock uses a 24×3 cube plus planes, not the Java sprite or the splash emitter.
  if (crossHook) family(crossHook).hold('No verified layout between the Java fishing hook sprite and the Bedrock fishing hook model');
  if (srcGrid === dstGrid) {
    // Some emitters agree on this grid, but e.g. Bedrock lava samples a 4×4 subregion.
    if (srcGrid === 128 && fromJava !== toJava) {
      extract(PARTICLE_SHEET, 128, 128, [{ name: PARTICLE_SHEET, x: 0, y: 0, w: 128, h: 128 }], partialParticles);
    }
    return plan;
  }
  if (input.has(particleAtlas)) plan.set(particleAtlas, { hold: 'Target does not use this Java particle atlas definition' });
  if (!dstGrid) {
    // Only the Bedrock cells whose emitter and Java binding agree.
    const cells = particleCells(dstFormat, srcGrid === 256, fromJava ? undefined : emitterOverrides(input));
    const applicable = srcFormat === 1 ? cells.filter(cell => cell.name !== PARTICLES + 'damage') : cells;
    extract(PARTICLE_SHEET, srcGrid, srcGrid, applicable, !fromJava ? partialParticles : srcGrid === 128 ? legacyParticles : undefined);
  } else if (!srcGrid) {
    if (!toJava) {
      for (const cell of particleCells(srcFormat, true)) {
        if (cell.name.startsWith(PARTICLES)) family(cell.name).hold('A Java particle sprite cannot supply a complete Bedrock particle sheet');
      }
    } else {
      const cells = particleCells(srcFormat, true).filter(({ name }) => {
        if (dstGrid === 128 && (name === PARTICLES + 'nautilus' || name.startsWith(PARTICLES + 'bubble_pop_')) ||
            dstFormat === 1 && name === PARTICLES + 'damage') {
          family(name).hold('Particle not present in the target Java version');
          return false;
        }
        return true;
      });
      assemble(PARTICLE_SHEET, dstGrid, dstGrid, cells, dstGrid === 128 ? legacyParticles : undefined);
    }
  } else if (srcGrid === 256) {
    extract(PARTICLE_SHEET, 256, 256, [{ name: PARTICLE_SHEET, x: 0, y: 0, w: 128, h: 128 }],
      toJava ? 'The 128-grid does not include 1.13 bubble pops or nautilus. ' + legacyParticles : partialParticles);
  } else {
    family(PARTICLE_SHEET).hold('The Java 1.13 particle sheet also needs separate bubble pop and nautilus cells');
  }
  return plan;
}
