import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionOptions, PackReport } from './types';

const gui = 'assets/minecraft/textures/gui/';
const sprites = gui + 'sprites/';
const icons = gui + 'icons.png';
const heart = sprites + 'hud/heart/full.png';
const bar = sprites + 'hud/hotbar.png';
const atlas = 'assets/minecraft/atlases/gui.json';
const ui = 'textures/ui/';
const json = (value: unknown) => strToU8(JSON.stringify(value));
const normal = (path: string) => path.replace(/\.png$/, '_n.png');
type Files = Record<string, Uint8Array>;

function image(w: number, h: number, tag: number, tga = false) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = tag;
    data[i * 4 + 1] = i % w;
    data[i * 4 + 2] = Math.floor(i / w);
    data[i * 4 + 3] = [0, 71, 179, 255][i % 4];
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(w, h, data);
}

async function pack(files: Files, options: Partial<ConversionOptions> = {}, reverse = false) {
  const opts: ConversionOptions = {
    direction: 'java-to-java', sourceJavaVersionId: '1.20.2', javaVersionId: '1.20.0',
    bedrockVersionId: '1.26.70', enableGuiConversion: true, enableAudioReencode: false, ...options,
  };
  const zip = zipSync(reverse ? Object.fromEntries(Object.entries(files).reverse()) : files);
  const { buffer, report } = await convertBuffer(zip.slice().buffer, opts.direction.startsWith('java') ? 'gui.zip' : 'gui.mcpack', opts);
  return { out: buffer ? unzipSync(buffer) : {}, report };
}

function warning(report: PackReport, filename: string, reason: RegExp) {
  const rows = report.details.filter(d => d.filename === filename && d.warning);
  expect(rows.map(d => d.reason)).toEqual([expect.stringMatching(reason)]);
}

const base = image(256, 256, 11);
const full = image(9, 9, 51);
const up = { sourceJavaVersionId: '1.20.0', javaVersionId: '1.20.2' };
const fromBE = { direction: 'bedrock-to-java', javaVersionId: '1.12.2' } as const;

// Expected bytes are placed directly from independent GUI coordinates, not from the converter's crop table.
function patch(bytes: Uint8Array, ...parts: [number, number, Uint8Array][]) {
  const sheet = decodePngToRgbaSync(bytes)!;
  for (const [x, y, png] of parts) {
    const part = decodePngToRgbaSync(png)!;
    for (let row = 0; row < part.height; row++) {
      sheet.rgba.set(part.rgba.subarray(row * part.width * 4, (row + 1) * part.width * 4), ((y + row) * sheet.width + x) * 4);
    }
  }
  return sheet.rgba;
}

describe('GUI sheets and atlas references', () => {
  it('never replaces a whole sheet with one sprite or accepts a malformed base', async () => {
    for (const [name, settings] of [[heart, {}], [ui + 'heart.png', fromBE],
      [sprites + 'widget/button.png', {}], [sprites + 'boss_bar/pink_background.png', {}]] as const) {
      const { out, report } = await pack({ [name]: full }, settings);
      expect(Object.keys(out).filter(k => k.includes('/gui/'))).toEqual([]);
      warning(report, name, /missing.*base|base.*missing/i);
      expect(report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
    }
    for (const bytes of [image(256, 128, 77), new Uint8Array([1, 2, 3])]) {
      const { out, report } = await pack({ [icons]: bytes, [heart]: full });
      expect(icons in out).toBe(false);
      warning(report, icons, /invalid|decode/i);
    }
  });

  it.each([1, 2, 3, 4])('preserves every independent pixel and exact alpha at %ix, including transparent patches', async scale => {
    const sheet = image(256 * scale, 256 * scale, 30);
    const cases: [string, number, number][] = [
      ['heart/container', 16, 0], ['heart/full', 52, 0], ['heart/half', 61, 0],
      ['heart/poisoned_full', 88, 0], ['heart/absorbing_half', 169, 0],
      ['heart/frozen_full', 178, 0], ['food_full_hunger', 88, 27],
    ];
    const files: Files = { [icons]: sheet };
    const expected = patch(sheet, ...cases.map(([name, x, y], i): [number, number, Uint8Array] => {
      const bytes = image(9 * scale, 9 * scale, i + 80);
      files[sprites + 'hud/' + name + '.png'] = bytes;
      return [x * scale, y * scale, bytes];
    }));
    for (const reverse of [true, false]) {
      const { out, report } = await pack(files, {}, reverse);
      expect(Buffer.from(decodePngToRgbaSync(out[icons])!.rgba).equals(expected)).toBe(true);
      expect(report.details.filter(d => d.outputPath === icons && d.status === 'converted')).toHaveLength(1);
      expect(report.skippedCount).toBe(0);
    }
  });

  it('does not scale the base, flatten animation or silently use the flash state as the normal state', async () => {
    const flash = sprites + 'hud/heart/frozen_full_blinking.png';
    const half = sprites + 'hud/heart/half.png';
    const poison = sprites + 'hud/heart/poisoned_full.png';
    const { out, report } = await pack({
      [icons]: base, [heart]: image(18, 18, 52), [half]: full, [half + '.mcmeta']: json({ animation: { frametime: 4 } }),
      [poison]: full, [poison + '.mcmeta']: json({ gui: { scaling: { type: 'tile', width: 9, height: 9 } } }),
      [flash]: full,
    });
    expect(Buffer.from(out[icons]).equals(base)).toBe(true);
    warning(report, heart, /size|scale/i);
    warning(report, half, /animation/i);
    warning(report, poison, /tile|scaling/i);
    warning(report, flash, /shared/i);
  });

  it('patches materials from the same sprite or leaves the original color and normal together', async () => {
    const n = image(256, 256, 41), alt = image(9, 9, 99);
    for (const reverse of [false, true]) {
      const files = { [icons]: base, [normal(icons)]: n, [heart]: full };
      const ok = await pack({ ...files, [normal(heart)]: alt }, { enablePbrConversion: true }, reverse);
      for (const [path, original, replacement] of [[icons, base, full], [normal(icons), n, alt]] as const) {
        expect(Buffer.from(decodePngToRgbaSync(ok.out[path])!.rgba).equals(patch(original, [52, 0, replacement]))).toBe(true);
      }
      for (const extra of [{}, { [normal(heart)]: image(18, 18, 73) }]) {
        const held = await pack({ ...files, ...extra }, {}, reverse);
        expect(Buffer.from(held.out[icons]).equals(base)).toBe(true);
        expect(Buffer.from(held.out[normal(icons)]).equals(n)).toBe(true);
        warning(held.report, heart, /material|PBR/i);
      }
    }
  });

  it('splits color and materials together, with target sprites winning as a unit', async () => {
    const button = sprites + 'widget/button.png';
    const files = { [icons]: base, [normal(icons)]: image(256, 256, 73), [gui + 'widgets.png']: base,
      [heart]: full, [button]: image(200, 20, 82) };
    const { out } = await pack(files, up);
    expect(Buffer.from(out[heart]).equals(full)).toBe(true);
    expect(out[normal(heart)]).toBeUndefined();
    const half = sprites + 'hud/heart/half.png';
    expect(decodePngToRgbaSync(out[half])!.rgba.slice(0, 4)).toEqual(Uint8Array.of(11, 61, 0, 71));
    expect(decodePngToRgbaSync(out[normal(half)])!.rgba[0]).toBe(73);
    expect(out[button + '.mcmeta']).toBeUndefined();
    for (const [name, border] of [['disabled', 1], ['highlighted', 3]]) {
      const meta = JSON.parse(strFromU8(out[sprites + 'widget/button_' + name + '.png.mcmeta']));
      expect(meta.gui.scaling).toEqual({ type: 'nine_slice', width: 200, height: 20, border });
    }
  });

  it('resolves static atlas singles against the source overlay and rejects dynamic or missing bindings', async () => {
    const alt = 'assets/demo/textures/special/life.png';
    const packMeta = json({ pack: { pack_format: 18 }, overlays: { entries: [{ formats: 18, directory: 'live' }] } });
    const single = { type: 'minecraft:single', sprite: 'minecraft:hud/heart/full', resource: 'demo:special/life' };
    const files = { 'pack.mcmeta': packMeta, [icons]: base, [heart]: image(9, 9, 72),
      [atlas]: json({ sources: [single] }) };
    for (const reverse of [true, false]) {
      const { out, report } = await pack({ ...files, [alt]: image(9, 9, 21), ['live/' + alt]: full }, {}, reverse);
      expect(Buffer.from(decodePngToRgbaSync(out[icons])!.rgba).equals(patch(base, [52, 0, full]))).toBe(true);
      warning(report, heart, /atlas/i);
      const be = await pack({ ...files, [alt]: full }, { direction: 'java-to-bedrock' }, reverse);
      expect(Buffer.from(be.out[ui + 'heart.png']).equals(full)).toBe(true);
    }
    for (const rule of [single, { type: 'filter', pattern: { path: 'hud/.*' } }, { ...single, resource: './alt' }]) {
      const { out, report } = await pack({ ...files, [atlas]: json({ sources: [rule] }) });
      expect(Buffer.from(out[icons]).equals(base)).toBe(true);
      warning(report, atlas, /atlas/i);
    }
  });

  it('accepts dots within atlas identifiers but rejects empty or relative components', async () => {
    const single = (resource: string) => json({ sources: [{ type: 'single', sprite: 'hud/heart/full', resource }] });
    const files = { [icons]: base, 'assets/my.ns/textures/custom/heart.v1.png': full, [atlas]: single('my.ns:custom/heart.v1') };
    const je = await pack(files);
    expect(Buffer.from(decodePngToRgbaSync(je.out[icons])!.rgba).equals(patch(base, [52, 0, full]))).toBe(true);
    const be = await pack(files, { direction: 'java-to-bedrock' }, true);
    expect(be.out[ui + 'heart.png']).toEqual(full);
    for (const id of ['my.ns:custom/./heart.v1', 'my.ns:custom//heart.v1', '.:custom/heart.v1']) {
      const { out, report } = await pack({ ...files, [atlas]: single(id) });
      expect(out[icons]).toEqual(base);
      warning(report, atlas, /atlas/i);
    }
  });

  it('uses one atlas source for all hotbar columns and never falls back to an unbound strip', async () => {
    const custom = 'assets/demo/textures/strip.png';
    const files = { [gui + 'widgets.png']: base, [bar]: image(182, 22, 76),
      [atlas]: json({ sources: [{ type: 'single', sprite: 'hud/hotbar', resource: 'demo:strip' }] }) };
    const opts = { direction: 'java-to-bedrock' as const };
    for (const reverse of [true, false]) {
      const bound = await pack({ ...files, [custom]: image(182, 22, 55) }, opts, reverse);
      const columns = Object.keys(bound.out).filter(k => k.startsWith(ui + 'hotbar_'));
      expect(columns).toHaveLength(11);
      for (const name of columns) expect(decodePngToRgbaSync(bound.out[name])!.rgba[0]).toBe(55);
      const missing = await pack(files, opts, reverse);
      expect(Object.keys(missing.out).some(k => k.startsWith(ui + 'hotbar_'))).toBe(false);
      warning(missing.report, atlas, /atlas/i);
    }
  });

  it('joins only a complete hotbar or uses the actual missing pixels from an enabled GUI sheet', async () => {
    const slot = image(20, 22, 88);
    const part = ui + 'hotbar_0.png';
    const opts = { ...fromBE, javaVersionId: '1.20.2' };
    const files = { [part]: slot, 'textures/gui/gui.png': base };
    for (const enableGuiConversion of [false, undefined]) {
      const held = await pack(files, { ...opts, enableGuiConversion });
      expect(held.out[bar]).toBeUndefined();
      warning(held.report, part, /hotbar/i);
    }
    const { out } = await pack(files, opts);
    const pixels = decodePngToRgbaSync(out[bar])!.rgba;
    const expected = patch(base, [1, 0, slot]);
    for (let y = 0; y < 22; y++) {
      expect(Buffer.from(pixels.slice(y * 728, (y + 1) * 728)).equals(expected.slice(y * 1024, y * 1024 + 728))).toBe(true);
    }
    const input = image(182, 22, 138);
    const split = await pack({ [bar]: input }, { direction: 'java-to-bedrock', enableGuiConversion: false });
    const whole = await pack(split.out, opts, true);
    expect(Buffer.from(decodePngToRgbaSync(whole.out[bar])!.rgba).equals(decodePngToRgbaSync(input)!.rgba)).toBe(true);
  });

  it('does not bind a conflicting PNG/TGA, layout or shared-region fallback to the wrong patch', async () => {
    const path = ui + 'heart.png';
    const layout = 'ui/hud_screen.json';
    const files = { 'textures/gui/icons.tga': image(256, 256, 11, true),
      [path]: full, [ui + 'heart.tga']: image(9, 9, 12, true),
      [ui + 'freeze_heart.png']: image(9, 9, 84), [ui + 'freeze_heart_flash.png']: image(9, 9, 45),
      [layout]: json({ icon: { texture: '$heart' } }) };
    for (const reverse of [true, false]) {
      const { out, report } = await pack(files, { ...fromBE, javaVersionId: '1.20.0' }, reverse);
      const expected = patch(base, [52, 0, full], [178, 0, files[ui + 'freeze_heart.png']]);
      expect(Buffer.from(decodePngToRgbaSync(out[icons])!.rgba).equals(expected)).toBe(true);
      warning(report, ui + 'freeze_heart_flash.png', /shared/i);
      warning(report, layout, /layout|UI JSON/i);
      expect(report.details.filter(d => d.filename === ui + 'heart.tga')).toHaveLength(1);
    }
  });

  it('preserves same-version artwork, gates versioned sprites and reports Bedrock UI-only roles', async () => {
    const files = { [icons]: base, [heart]: full };
    const same = await pack(files, { sourceJavaVersionId: '1.20.0' });
    expect(Buffer.from(same.out[icons]).equals(base)).toBe(true);
    expect(Buffer.from(same.out[heart]).equals(full)).toBe(true);
    const air = sprites + 'hud/air_empty.png';
    const missing = await pack({ [air]: full }, { sourceJavaVersionId: '1.21.2', javaVersionId: '1.21.0' });
    expect(missing.out[air]).toBeUndefined();
    warning(missing.report, air, /1\.21\.2|target/i);
    const down = await pack({ [air]: full }, { direction: 'java-to-bedrock', bedrockVersionId: '1.20.80', sourceJavaVersionId: '1.21.2' });
    expect(down.out[ui + 'bubble_empty.png']).toBeUndefined();
    warning(down.report, air, /target|unmapped/i);
    const be = await pack({ [ui + 'bubble_empty.png']: full }, {
      direction: 'bedrock-to-bedrock', sourceBedrockVersionId: '1.26.70', bedrockVersionId: '1.20.80',
    });
    expect(Buffer.from(be.out[ui + 'bubble_empty.png']).equals(full)).toBe(true);
    warning(be.report, ui + 'bubble_empty.png', /target|binding/i);
  });

  it('does not invent missing theme colors, progress areas or a smaller resolution', async () => {
    const panel = ui + 'dialog_background_opaque.png', cell = ui + 'cell_image.png';
    const flame = ui + 'flame_full_image.png', furnace = gui + 'container/furnace.png';
    const theme = { [panel]: image(16, 16, 76), [cell]: image(5, 5, 81) };
    for (const files of [{ [cell]: theme[cell] }, { [panel]: theme[panel] }, { ...theme, [cell]: image(6, 5, 92) },
      { [cell]: image(40, 40, 19), [panel]: image(128, 128, 81) }]) {
      const { out, report } = await pack(files, fromBE);
      expect(Object.keys(out).some(name => name.includes('/gui/container/'))).toBe(false);
      expect(report.details.some(d => d.warning && /panel|theme/i.test(d.reason!))).toBe(true);
    }
    const partial = { ...theme, [flame]: image(14, 14, 86) };
    const { out, report } = await pack(partial, fromBE);
    expect(furnace in out).toBe(false);
    warning(report, flame, /missing|incomplete/i);
    const parts = { ...partial, [ui + 'arrow_active.png']: image(24, 16, 34),
      [ui + 'flame_empty_image.png']: image(14, 14, 91), [ui + 'arrow_inactive.png']: image(22, 15, 94) };
    const ready = await pack(parts, fromBE);
    const sheet = decodePngToRgbaSync(ready.out[furnace])!;
    expect(sheet.rgba.slice(704, 708)).toEqual(Uint8Array.of(86, 0, 0, 0));
    expect(ready.report.details.find(d => d.outputPath === furnace)?.warning).toBe(true);
    expect(gui + 'container/blast_furnace.png' in ready.out).toBe(false); // Java 1.12.2
    const modern = await pack({ [flame]: parts[flame] }, { ...fromBE, javaVersionId: '1.20.2' });
    expect(modern.out[sprites + 'container/furnace/lit_progress.png']).toEqual(parts[flame]);
    expect(furnace in modern.out).toBe(false);
  });

  it('keeps custom panel sizing out of inferred nine-slice layouts and preserves same-edition JSON', async () => {
    const panel = ui + 'dialog_background_opaque';
    const files = { [panel + '.png']: image(16, 16, 50), [ui + 'cell_image.png']: image(5, 5, 45),
      [panel + '.json']: json({ base_size: [16, 16], nineslice_size: 2 }) };
    const blocked = await pack(files, fromBE);
    expect(gui + 'container/generic_54.png' in blocked.out).toBe(false);
    warning(blocked.report, panel + '.json', /scaling|slice/i);
    const kept = await pack(files, { direction: 'bedrock-to-bedrock', sourceBedrockVersionId: '1.20.50' });
    expect(kept.out[panel + '.json']).toEqual(files[panel + '.json']);
  });

  it('keeps the original rectangular trader sheet and only patches its exact progress region', async () => {
    const sheet = gui + 'container/villager2.png', modern = gui + 'container/villager.png';
    const part = sprites + 'container/villager/out_of_stock.png';
    const data = image(512, 256, 23), replacement = image(28, 21, 91);
    const split = await pack({ [sheet]: data }, up);
    expect(Buffer.from(split.out[modern]).equals(data)).toBe(true);
    expect(decodePngToRgbaSync(split.out[part])!.rgba.slice(0, 4)).toEqual(Uint8Array.of(23, 55, 0, 255));
    const merged = await pack({ [modern]: data, [part]: replacement });
    expect(Buffer.from(decodePngToRgbaSync(merged.out[sheet])!.rgba).equals(patch(data, [311, 0, replacement]))).toBe(true);
    const legacy = await pack({ [modern]: data, [part]: replacement }, { javaVersionId: '1.13.0' });
    expect(legacy.report.details.some(d => d.filename === part && d.warning)).toBe(true);
    expect(!legacy.out[modern] || Buffer.from(legacy.out[modern]).equals(data)).toBe(true);
  });

  it('prevents inactive sheets and companions from winning a claimed atlas role', async () => {
    const files = { [icons]: base, [heart]: full, [atlas]: json({ sources: [{ type: 'single', sprite: 'hud/heart/full', resource: 'foo:missing' }] }) };
    const be = await pack(files, { direction: 'java-to-bedrock' });
    expect(be.out[ui + 'heart.png']).toBeUndefined();
    warning(be.report, atlas, /atlas/i);
    const orphan = await pack({ [icons]: base, [normal(heart)]: image(9, 9, 25), [heart + '.mcmeta']: json({ animation: {} }) }, up);
    expect(orphan.out[normal(heart)]).toBeUndefined();
    expect(orphan.out[heart + '.mcmeta']).toBeUndefined();
    warning(orphan.report, normal(heart), /orphan/i);
  });

  it('keeps unrelated PBR when a UI texture set shares an alias, and excludes dedicated UI material files', async () => {
    const stone = 'textures/blocks/stone', set = ui + 'heart.texture_set.json';
    const files = { [ui + 'heart.png']: full, [ui + 'spark.png']: image(9, 9, 30),
      [stone + '.png']: image(16, 16, 113), [stone + '_normal.png']: image(16, 16, 80),
      [set]: json({ format_version: '1.16.100', 'minecraft:texture_set': {
        color: 'heart', normal: stone + '_normal', metalness_emissive_roughness: 'spark',
      } }) };
    for (const reverse of [false, true]) {
      const { out, report } = await pack(files, { ...fromBE, javaVersionId: '1.21.4', enablePbrConversion: true }, reverse);
      expect(out[heart]).toEqual(full);
      expect(out['assets/minecraft/textures/block/stone_n.png']).toBeDefined();
      expect(Object.keys(out).some(path => path.includes('spark') || path === normal(heart))).toBe(false);
      warning(report, set, /UI material/i);
    }
  });

  it('respects an active sprite even if the requested scale or animation cannot be converted', async () => {
    const directory = { type: 'directory', source: 'gui/sprites', prefix: '' };
    const opts = { direction: 'java-to-bedrock' } as const;
    for (const reverse of [true, false]) {
      const files = { [icons]: base, [heart]: full, [heart + '.mcmeta']: json({ animation: {} }) };
      const { out, report } = await pack(files, opts, reverse);
      expect(out[ui + 'heart.png']).toBeUndefined();
      expect(out[ui + 'heart_half.png']).toBeDefined();
      warning(report, heart, /animat/i);
      const plain = await pack({ [atlas]: json({ sources: [directory] }), [icons]: base }, opts, reverse);
      expect(plain.out[ui + 'heart_half.png']).toBeDefined();
      const single = { type: 'single', sprite: 'hud/heart/full', resource: 'demo:life' };
      const custom = await pack({
        [icons]: base, [heart]: full, 'assets/demo/textures/life.png': image(9, 9, 86),
        [atlas]: json({ sources: [single, { ...single, resource: 'gui/sprites/hud/heart/full' }] }),
      }, {}, reverse);
      expect(Buffer.from(custom.out[icons]).equals(base)).toBe(true);
      warning(custom.report, atlas, /ambiguous/i);
    }
  });

  it('uses complete hotbar columns at their own resolution even alongside an older sheet', async () => {
    const original = image(364, 44, 76);
    const input = await pack({ [bar]: original }, { direction: 'java-to-bedrock' });
    for (const reverse of [false, true]) {
      const { out } = await pack({ ...input.out, 'textures/gui/gui.png': base }, { ...fromBE, javaVersionId: '1.20.2' }, reverse);
      expect(Buffer.from(decodePngToRgbaSync(out[bar])!.rgba).equals(decodePngToRgbaSync(original)!.rgba)).toBe(true);
    }
  });

  it('rejects wrong-sized sheet maps and reports a non-standard container instead of claiming a crop', async () => {
    const direct = await pack({ [icons]: base, [normal(icons)]: full, [heart]: full });
    expect(direct.out[normal(icons)]).toBeUndefined();
    expect(Buffer.from(direct.out[icons]).equals(base)).toBe(true);
    warning(direct.report, normal(icons), /size|mismatch/i);
    const furnace = gui + 'container/furnace.png';
    const custom = gui + 'container/custom.png';
    const assets = { [furnace]: full, [custom]: full, [custom + '.mcmeta']: json({ animation: {} }) };
    const legacy = await pack(assets, up);
    expect(legacy.out[furnace]).toEqual(full);
    expect(legacy.out[custom + '.mcmeta']).toEqual(assets[custom + '.mcmeta']);
    warning(legacy.report, furnace, /size|dimensions|unverified/i);
    expect(legacy.out[sprites + 'container/furnace/lit_progress.png']).toBeUndefined();
  });

  it('never shadows an explicit Bedrock TGA with a PNG cut from an old sheet', async () => {
    const sheet = 'textures/gui/icons.tga';
    const tga = ui + 'heart.tga';
    const opts = { direction: 'bedrock-to-bedrock', sourceBedrockVersionId: '1.12.0', bedrockVersionId: '1.26.70' } as const;
    for (const reverse of [true, false]) {
      const files = { [sheet]: image(256, 256, 43, true), [tga]: image(9, 9, 97, true) };
      const { out } = await pack(files, opts, reverse);
      expect(out[tga]).toEqual(files[tga]);
      expect(out[ui + 'heart.png']).toBeUndefined();
      expect(decodePngToRgbaSync(out[ui + 'heart_half.png'])!.rgba[0]).toBe(43);
      const png = await pack({ 'textures/gui/icons.png': base, [tga]: files[tga] }, opts, reverse);
      expect(png.out[ui + 'heart.png']).toBeUndefined();
      const same = await pack(files, { ...opts, bedrockVersionId: '1.12.0' }, reverse);
      expect(same.out[ui + 'heart_half.png']).toBeUndefined();
    }
  });

  it('uses the active Java slot generation for both the inset and its border', async () => {
    const horse = gui + 'container/horse.png';
    const legacy = sprites + 'container/horse/armor_slot.png';
    const slot = sprites + 'container/slot/horse_armor.png';
    const files = { [horse]: base, [legacy]: image(18, 18, 66), [slot]: image(16, 16, 91) };
    for (const reverse of [true, false]) {
      for (const sourceJavaVersionId of ['1.21.2', '1.21.4']) {
        const { out, report } = await pack(files, { sourceJavaVersionId }, reverse);
        const expected = sourceJavaVersionId === '1.21.2'
          ? patch(base, [0, 220, files[legacy]]) : patch(base, [1, 221, files[slot]]);
        expect(Buffer.from(decodePngToRgbaSync(out[horse])!.rgba).equals(expected)).toBe(true);
        warning(report, sourceJavaVersionId === '1.21.2' ? slot : legacy, /slot|source|collision/i);
      }
    }
  });

  it('moves slot maps and metadata with the selected color across 1.21.4, including the 1px inset', async () => {
    const old = sprites + 'container/horse/armor_slot.png';
    const slot = sprites + 'container/slot/horse_armor.png';
    const color = image(18, 18, 12), bump = image(18, 18, 77);
    const info = json({ texture: { blur: false } });
    const opts = { sourceJavaVersionId: '1.21.2', javaVersionId: '1.21.4' };
    for (const reverse of [false, true]) {
      const data = { [old]: color, [normal(old)]: bump, [old + '.mcmeta']: info };
      const { out } = await pack(data, opts, reverse);
      expect(out[slot + '.mcmeta']).toEqual(info);
      expect(out[normal(old)]).toBeUndefined();
      expect(out[old + '.mcmeta']).toBeUndefined();
      const back = await pack(out, { sourceJavaVersionId: '1.21.4', javaVersionId: '1.21.2' }, reverse);
      for (const [from, to, tag] of [[old, slot, 12], [normal(old), normal(slot), 77]] as const) {
        const center = decodePngToRgbaSync(out[to])!;
        expect(center.width).toBe(16);
        expect(center.rgba.slice(0, 3)).toEqual(Uint8Array.of(tag, 1, 1));
        const framed = decodePngToRgbaSync(back.out[from])!;
        expect(framed.width).toBe(18);
        expect(framed.rgba[3]).toBe(0);
        expect(framed.rgba.slice(76, 80)).toEqual(center.rgba.slice(0, 4));
      }
      const supplied = image(16, 16, 39);
      const both = await pack({ ...data, [slot]: supplied }, opts, reverse);
      expect(both.out[slot]).toEqual(supplied);
      expect(both.out[normal(slot)]).toBeUndefined();
      expect(both.out[slot + '.mcmeta']).toBeUndefined();
      warning(both.report, normal(old), /collision/i);
      const invalid = await pack({ [old]: color, [normal(old)]: full }, opts, reverse);
      expect(invalid.out[normal(slot)]).toBeUndefined();
      warning(invalid.report, normal(old), /size/i);
    }
  });

  it('preserves compatible effect scaling, warns on unavailable variants and never attaches a losing map', async () => {
    const effect = sprites + 'container/inventory/effect_background';
    const common = effect + '.png', large = effect + '_large.png', small = effect + '_small.png';
    const info = { gui: { scaling: { type: 'nine_slice', width: 32, height: 32, border: 4 } } };
    const up = { sourceJavaVersionId: '1.21.9', javaVersionId: '1.21.11' };
    const down = { sourceJavaVersionId: '1.21.11', javaVersionId: '1.21.9' };
    const largeImage = image(120, 32, 4), bg = image(32, 32, 8);
    const res = await pack({ [large]: largeImage, [small]: bg }, up);
    expect(res.out[common]).toEqual(largeImage);
    warning(res.report, small, /state|variant|background/i);
    const supplied = await pack({ [common]: bg, [large]: largeImage, [normal(large)]: largeImage }, up);
    expect(supplied.out[normal(common)]).toBeUndefined();
    expect(JSON.parse(strFromU8(supplied.out[common + '.mcmeta']))).toEqual(info);
    const back = await pack({ [common]: bg, [common + '.mcmeta']: json(info), [effect + '_ambient.png']: bg }, down);
    expect(back.out[large]).toEqual(bg);
    expect(back.out[large + '.mcmeta']).toEqual(json(info));
    warning(back.report, effect + '_ambient.png', /state|variant|background/i);
  });

  it('does not reinterpret the pre-Village & Pillage sheet or read frozen hearts from an older Bedrock base', async () => {
    const old = gui + 'container/villager.png', next = gui + 'container/villager2.png';
    for (const [sourceJavaVersionId, javaVersionId, name, target, data] of [
      ['1.13.0', '1.14.0', old, next, base], ['1.14.0', '1.13.0', next, old, image(512, 256, 8)],
    ] as const) {
      const result = await pack({ [name]: data }, { sourceJavaVersionId, javaVersionId });
      expect(result.out[target]).toBeUndefined();
      warning(result.report, name, /villager|layout/i);
    }
    const files = { 'textures/gui/icons.png': base };
    const opts = { ...fromBE, javaVersionId: '1.20.2', sourceBedrockVersionId: '1.26.70' };
    const fallback = await pack(files, opts);
    const frozen = sprites + 'hud/heart/frozen_full.png';
    expect(fallback.out[frozen]).toBeUndefined();
    const direct = await pack({ ...files, [ui + 'freeze_heart.png']: full }, opts);
    expect(direct.out[frozen]).toEqual(full);
  });

  it('checks real sprite lifetimes without treating an unknown custom name as vanilla', async () => {
    const custom = sprites + 'friends/custom.png';
    for (const [id, present, absent] of [
      ['container/crafter/disabled_slot', '1.20.3', '1.20.2'],
      ['container/bundle/background', '1.21.0', '1.21.2'],
      ['container/bundle/slot_background', '1.21.2', '1.21.0'],
      ['container/slot/brewing_fuel', '1.21.4', '1.21.2'],
      ['hud/locator_bar_background', '1.21.6', '1.21.5'],
      ['container/slot/spear', '1.21.11', '1.21.9'],
      ['widget/preedit', '26.1.0', '1.21.11'],
      ['friends/button', '26.3.0', '26.1.0'],
      ['friends/tab_focused', '26.4.0', '26.3.0'],
    ]) {
      const path = sprites + id + '.png';
      const files = { [path]: full, [custom]: full };
      const { out, report } = await pack(files, { sourceJavaVersionId: present, javaVersionId: absent });
      expect(path in out, id).toBe(false);
      expect(out[custom]).toEqual(full);
      warning(report, path, /target|variant/i);
      expect((await pack(files, { sourceJavaVersionId: absent, javaVersionId: present })).out[path]).toEqual(full);
    }
  });

  it('does not advertise an absent UI target or claim a verified Bedrock binding without a fixed sample', async () => {
    for (const [id, name, absent, present] of [
      ['slot/ingot', 'ingot_image', '1.14.0', '1.16.0'],
      ['inventory/effect_background_ambient', 'effect_background_ambient', '1.21.50', '1.26.50'],
    ]) {
      const input = sprites + 'container/' + id + '.png', path = ui + name + '.png';
      const opts = { direction: 'java-to-bedrock', sourceJavaVersionId: '26.4.0' } as const;
      const missing = await pack({ [input]: full }, { ...opts, bedrockVersionId: absent });
      expect(path in missing.out).toBe(false);
      warning(missing.report, input, /target|unmapped/i);
      expect((await pack({ [input]: full }, { ...opts, bedrockVersionId: present })).out[path]).toEqual(full);
    }
    for (const bedrockVersionId of ['1.17.0', '1.26.71']) {
      const { out, report } = await pack({ [heart]: full }, { direction: 'java-to-bedrock', bedrockVersionId });
      expect(out[ui + 'heart.png']).toEqual(full);
      warning(report, heart, /unverified|sample/i);
    }
  });

  it('never borrows row 45 from a Java widget sheet for the 24px Bedrock highlight', async () => {
    const path = ui + 'selected_hotbar_slot.png';
    const modern = sprites + 'hud/hotbar_selection.png';
    for (const z of [1, 3]) {
      const sheet = image(256 * z, 256 * z, 11);
      const short = image(24 * z, 23 * z, 20);
      for (const [sourceJavaVersionId, name, bytes] of [
        ['1.20.0', gui + 'widgets.png', sheet], ['1.20.2', modern, short],
      ] as const) {
        const { out, report } = await pack({ [name]: bytes }, { direction: 'java-to-bedrock', sourceJavaVersionId });
        const highlight = decodePngToRgbaSync(out[path])!;
        expect([highlight.width, highlight.height]).toEqual([24 * z, 24 * z]);
        expect(highlight.rgba.subarray(23 * z * highlight.width * 4).every(b => b === 0)).toBe(true);
        const top = decodePngToRgbaSync(bytes)!;
        const offset = bytes === short ? 0 : 22 * z;
        for (let y = 0; y < 23 * z; y++) {
          const a = (y + offset) * top.width * 4, b = y * highlight.width * 4;
          expect(Buffer.from(highlight.rgba.subarray(b, b + 96 * z)).equals(top.rgba.subarray(a, a + 96 * z))).toBe(true);
        }
        expect(report.details.find(d => d.outputPath === path)?.warning).toBe(true);
      }
    }
  });

  it('treats Java empty slot images as UI, never exporting an orphan item texture set', async () => {
    const item = 'assets/minecraft/textures/item/';
    const ingot = item + 'empty_slot_ingot.png';
    const axe = item + 'empty_slot_axe.png';
    const material = normal(ingot);
    const modern = sprites + 'container/slot/ingot.png';
    const iron = item + 'iron_ingot.png';
    const metal = image(16, 16, 45), slot = image(16, 16, 74), map = image(16, 16, 184);
    const opts = { sourceJavaVersionId: '1.21.2', enablePbrConversion: true };
    for (const reverse of [false, true]) {
      const files = { [ingot]: slot, [material]: map, [axe]: full, [iron]: metal };
      const be = await pack(files, { ...opts, direction: 'java-to-bedrock' }, reverse);
      expect(be.out[ui + 'ingot_image.png']).toEqual(slot);
      expect(be.out['textures/items/iron_ingot.png']).toEqual(metal);
      expect(Object.keys(be.out).some(k => k.includes('empty_slot_'))).toBe(false);
      warning(be.report, material, /UI|material|slot/i);
      warning(be.report, axe, /slot|overlay/i);
      const java = await pack(files, { ...opts, javaVersionId: '1.21.4' }, reverse);
      expect(java.out[modern]).toEqual(slot);
      expect(java.out[normal(modern)]).toEqual(map);
      const target = await pack({ ...files, [modern]: metal }, { ...opts, javaVersionId: '1.21.4' }, reverse);
      expect(target.out[modern]).toEqual(metal);
      expect(target.out[normal(modern)]).toBeUndefined();
      warning(target.report, material, /collision|winner|slot/i);
    }
  });

  it('does not mark the color skipped when only a companion is unreadable', async () => {
    const { out, report } = await pack({ [icons]: base, [normal(icons)]: base.slice(0, 40) }, up);
    expect(out[heart]).toBeDefined();
    expect(out[normal(heart)]).toBeUndefined();
    expect(report.details.some(d => d.filename === icons && d.status === 'skipped')).toBe(false);
    warning(report, normal(icons), /invalid|decode/i);
  });

  it('keeps the active binding for a modern container and never falls back to retired progress pixels', async () => {
    const furnace = gui + 'container/furnace.png';
    const fire = sprites + 'container/furnace/lit_progress.png';
    const files = { [furnace]: base, [fire]: image(14, 28, 82), [fire + '.mcmeta']: json({ animation: {} }) };
    const { out, report } = await pack(files, { direction: 'java-to-bedrock' });
    expect(out[ui + 'flame_full_image.png']).toBeUndefined();
    expect(out[ui + 'arrow_active.png']).toBeUndefined();
    expect(out[ui + 'flame_empty_image.png']).toBeDefined();
    warning(report, fire, /animation/i);
    const blast = gui + 'container/blast_furnace.png';
    const removed = await pack({ [blast]: base }, { sourceJavaVersionId: '1.14.0', javaVersionId: '1.13.0' });
    expect(removed.out[blast]).toBeUndefined();
    warning(removed.report, blast, /layout|target/i);
  });

  it('does not combine one trader base with a material from a different generation', async () => {
    const sheet = gui + 'container/villager2.png', native = gui + 'container/villager.png';
    const art = image(512, 256, 19);
    for (const reverse of [true, false]) {
      const { out, report } = await pack({ [sheet]: art, [normal(sheet)]: art, [native]: image(512, 256, 21) }, up, reverse);
      expect(decodePngToRgbaSync(out[native])!.rgba[0]).toBe(21);
      expect(out[normal(native)]).toBeUndefined();
      warning(report, normal(sheet), /sheet|target/i);
    }
  });

  it('holds back animated inset changes and UI metadata with unverified dimensions', async () => {
    const slot = sprites + 'container/horse/saddle_slot.png';
    const result = await pack({ [slot]: image(18, 36, 4), [slot + '.mcmeta']: json({ animation: {} }) },
      { sourceJavaVersionId: '1.21.2', javaVersionId: '1.21.4' });
    expect(result.out[sprites + 'container/slot/saddle.png']).toBeUndefined();
    warning(result.report, slot, /animation/i);
    const path = ui + 'heart.png';
    const custom = await pack({ [path]: full, 'textures/gui/icons.png': base,
      [ui + 'heart.json']: json({ base_size: [12, 12], nineslice_size: 3 }) }, fromBE);
    expect(Buffer.from(custom.out[icons]).equals(base)).toBe(true);
    warning(custom.report, path, /sizing|scaling/i);
    const air = sprites + 'hud/air_empty.png';
    const named = await pack({ [air]: full, 'assets/demo/textures/air.png': image(9, 9, 37),
      [atlas]: json({ sources: [{ type: 'single', sprite: 'hud/air_empty', resource: 'demo:air' }] }) },
      { direction: 'java-to-bedrock', sourceJavaVersionId: '1.21.2' });
    expect(decodePngToRgbaSync(named.out[ui + 'bubble_empty.png'])!.rgba[0]).toBe(37);
  });
});
