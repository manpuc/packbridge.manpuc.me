import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { inspectPack } from './pack-input';
import { encodeRgbaToPngSync, encodeRgbaToTgaSync, decodePngToRgbaSync } from './processors/image';
import { inspectZipPreview } from './security';
import type { ConversionOptions } from './types';

type Files = Record<string, Uint8Array>;
const json = (data: unknown) => strToU8(JSON.stringify(data));
const stone = 'textures/blocks/stone.png', dirt = 'textures/blocks/dirt.png';
const target = 'assets/minecraft/textures/block/';
const root = 'wrapper/';
const mark = (r: number, n = 16) => encodeRgbaToPngSync(n, n, new Uint8Array(n * n * 4).fill(r));
const base = mark(11), high = mark(55, 64), low = mark(99);
const lo = { name: 'Light', folder_name: 'lo', memory_tier: 1 };
const hi = { name: 'Sharp', folder_name: 'hi', memory_tier: 4 };
const layers = { [stone]: base, [dirt]: base, ['subpacks/hi/' + stone]: high, ['subpacks/lo/' + stone]: low };

function archive(subpacks: unknown, files: Files, reverse = false, wrapper = root) {
  const manifest = json({ format_version: 2, header: { name: 'Probe', min_engine_version: [1,26,70] },
    modules: [{ type: 'resources' }], subpacks });
  const entries = Object.entries({ 'manifest.json': manifest, ...files }).map(([k,v]) => [wrapper + k,v]);
  return zipSync(Object.fromEntries(reverse ? entries.reverse() : entries)).slice().buffer;
}

async function run(zip: ArrayBuffer, options: Partial<ConversionOptions> = {}) {
  const { buffer, report } = await convertBuffer(zip, 'test.mcpack', {
    direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, ...options,
  });
  expect(report.errorCount).toBe(0);
  return { out: unzipSync(buffer), report };
}

it.each([false, true])('uses declared choices in manifest order and validates the selected layer in the Worker (reverse %s)', async reverse => {
  for (const extra of [{}, { 'subpacks/lo/README.txt': strToU8('Notes') }, {
    ['subpacks/unused/' + stone]: mark(201), 'subpacks/unused/README': strToU8('Unused'),
  }] as Files[]) {
    const zip = archive([lo, hi], { ...layers, ...extra }, reverse);
    await expect(run(zip)).rejects.toThrow('SUBPACK_REQUIRED');
    const { subpacks } = inspectPack(inspectZipPreview(zip));
    expect(subpacks).toMatchObject({ declaredCount: 2, hasMismatch: false, invalidFolders: [],
      validSubpacks: [{ name: 'Light', folderName: 'lo', memoryTier: 1 }, { name: 'Sharp', folderName: 'hi', memoryTier: 4 }] });
    await expect(run(zip, { selectedSubpackFolder: 'unused' })).rejects.toThrow('SUBPACK_INVALID');
    for (const [id, color] of [['lo',low], ['hi',high]] as const) {
      const { out, report } = await run(zip, { selectedSubpackFolder: id });
      expect(out[target + 'stone.png']).toEqual(color);
      expect(out[target + 'dirt.png']).toEqual(base);
      expect(report.subpack).toMatchObject({ folderName: id, name: id === 'hi' ? 'Sharp' : 'Light' });
      expect(report.details.find(d => d.filename === root + stone)).toMatchObject({status: 'skipped', subpackReason: 'subpackOverridden'});
      expect(report.details.find(d => d.filename === root + 'subpacks/' + id + '/' + stone)).toMatchObject({status: 'converted', outputPath: target + 'stone.png'});
      expect(report.details.filter(d => d.subpackReason === 'subpackUnselected')).toHaveLength(1 + Number(id === 'hi' && 'subpacks/lo/README.txt' in extra));
      expect(report.details.filter(d => d.subpackReason === 'subpackUndeclared')).toHaveLength('subpacks/unused/README' in extra ? 2 : 0);
      expect(report.skippedCount).toBe(2 + Object.keys(extra).length);
    }
    const { out, report } = await run(zip, { selectedSubpackFolder: 'hi', extractBaseOnly: true });
    expect(out[target + 'stone.png']).toEqual(base);
    expect(report.subpack).toEqual({ mode: 'base-only' });
    expect(report.details.filter(d => d.subpackReason === 'subpackBaseExcluded')).toHaveLength(2 + Object.keys(extra).length);
  }
});

it('does not activate an undeclared or invalid layer even if the option is forged', async () => {
  for (const declaration of [undefined, []]) {
    const zip = archive(declaration, layers);
    const { out, report } = await run(zip);
    expect(out[target + 'stone.png']).toEqual(base);
    expect(report.subpack).toBeUndefined();
    expect(report.details.filter(d => d.subpackReason === 'subpackUndeclared')).toHaveLength(2);
    await expect(run(zip, { selectedSubpackFolder: 'hi' })).rejects.toThrow('SUBPACK_INVALID');
    await expect(run(zip, { extractBaseOnly: true })).rejects.toThrow('SUBPACK_INVALID');
  }
  for (const value of [null, {}, [null], [{ folder_name: 'missing', name: 'Default' }], [hi, hi], [hi, {folder_name:'HI'}],
    ...['', '.', '..', 'x/y', 'x\\y', '../hi', 'C:', '__proto__', 'hi\n'].map(folder_name => [{folder_name}])]) {
    const zip = archive(value, layers);
    const { subpacks } = inspectPack(inspectZipPreview(zip));
    expect(subpacks.hasMismatch).toBe(true);
    expect(subpacks.invalidFolders.length).toBeGreaterThan(0);
    await expect(run(zip)).rejects.toThrow('SUBPACK_MISSING');
    const { out, report } = await run(zip, { extractBaseOnly: true });
    expect(out[target + 'stone.png']).toEqual(base);
    expect(report.invalidSubpacks).toEqual(subpacks.invalidFolders);
  }
});

it('respects empty directory entries, safe descendants, exact names and incomplete declarations', async () => {
  const empty = { folder_name: 'Empty', name: '無効', memory_tier: 0 };
  for (const tail of ['Empty/', 'Empty/dir/', 'Empty/notes.txt']) {
    const zip = archive([empty, hi], { [stone]: base, ['subpacks\\' + tail.replaceAll('/','\\')]: new Uint8Array() }, true, '');
    const { subpacks } = inspectPack(inspectZipPreview(zip));
    expect(subpacks.validSubpacks).toMatchObject([{ folderName:'Empty', name:'無効', memoryTier:0 }]);
    expect(subpacks.invalidFolders).toEqual([{ folderName:'hi', reason:'subpackMissing' }]);
    expect(subpacks.hasMismatch).toBe(false);
    const { out, report } = await run(zip);
    expect(out[target + 'stone.png']).toEqual(base);
    expect(report.subpack).toMatchObject({ name:'無効', folderName:'Empty' });
    expect(report.invalidSubpacks).toEqual(subpacks.invalidFolders);
    await expect(run(zip,{selectedSubpackFolder:'empty'})).rejects.toThrow('SUBPACK_INVALID');
  }
  const zip = archive([empty, hi], { ...layers, 'subpacks/Empty/': new Uint8Array() });
  await expect(run(zip)).rejects.toThrow('SUBPACK_REQUIRED');
  expect((await run(zip,{selectedSubpackFolder:'Empty'})).out[target+'stone.png']).toEqual(base);
  const collapsed = archive([empty], { ...layers, 'subpacks/empty/': new Uint8Array() });
  await expect(run(collapsed)).rejects.toThrow('SUBPACK_MISSING');
});

it('requires real assets after selection, even when pack metadata or a README could be generated/copied', async () => {
  const zip = archive([hi], { 'pack_icon.png': base, 'README.txt': strToU8('Empty'), ['subpacks/hi/' + stone]: high });
  const { out, report } = await run(zip, { extractBaseOnly:true });
  expect(report.convertedCount).toBe(0);
  expect(report.zeroConversionReason).toBeDefined();
  expect(out).toEqual({});
  expect((await run(zip)).out[target + 'stone.png']).toEqual(high);
});

it('preserves each Bedrock layer including explicitly empty folders, independently of Java-only options', async () => {
  const zip = archive([hi,lo,{ folder_name:'empty', name:'Empty' }], { ...layers, 'subpacks/empty/':new Uint8Array() });
  const { out, report } = await run(zip, { direction: 'bedrock-to-bedrock', selectedSubpackFolder:'ghost', extractBaseOnly:true });
  for (const [k,v] of Object.entries(layers)) expect(out[k]).toEqual(v);
  expect(out['subpacks/empty/']).toBeDefined();
  expect(report.subpack).toBeUndefined();
  expect(report.totalFiles).toBe(5);
});

it.each([false,true])('uses only the selected material definitions and reads the base if not overlaid (reverse %s)', async reverse => {
  const folder = 'textures/blocks/', slot = folder + 'stone.texture_set.json';
  const ts = (normal:string) => json({ 'minecraft:texture_set': { color:'stone', normal } });
  const normal = mark(123);
  const zip = archive([hi,lo], {
    ...layers, [slot]:ts('common'), [folder+'common.png']:normal,
    ['subpacks/hi/' + slot]:ts('unique'), ['subpacks/lo/' + folder+'unique.png']:mark(68),
  }, reverse);
  const pbr = { enablePbrConversion:true };
  const chosen = await run(zip,{...pbr,selectedSubpackFolder:'hi'});
  expect(chosen.out[target+'stone.png']).toEqual(high);
  expect(chosen.out[target+'stone_n.png']).toBeUndefined();
  const fallback = await run(zip,{...pbr,selectedSubpackFolder:'lo'});
  expect(fallback.out[target+'stone.png']).toEqual(low);
  expect(decodePngToRgbaSync(fallback.out[target+'stone_n.png'])!.width).toBe(16);
  expect((await run(zip,{selectedSubpackFolder:'lo'})).out[target+'stone_n.png']).toBeUndefined();
});

it('distinguishes display labels from exact IDs and never uses memory or ZIP order as priority', async () => {
  const choices = [{ ...lo, name:'Same', memory_tier:0 }, { ...hi, name:'Same' }];
  const zip = archive(choices, { ...layers, ['SUBPACKS/hi/' + dirt]: high });
  const preview = inspectPack(inspectZipPreview(zip));
  expect(preview.subpacks.validSubpacks).toEqual([
    { folderName:'lo', name:'Same', memoryTier:0 }, { folderName:'hi', name:'Same', memoryTier:4 },
  ]);
  const result = await run(zip, { selectedSubpackFolder:'hi' });
  expect(result.out[target + 'dirt.png']).toEqual(high);
  await expect(run(zip, { selectedSubpackFolder:'Same' })).rejects.toThrow('SUBPACK_INVALID');
  await expect(run(zip, { selectedSubpackFolder:'', extractBaseOnly:false })).rejects.toThrow('SUBPACK_INVALID');
  await expect(run(zip, { selectedSubpackFolder:'hi', extractBaseOnly:'false' as unknown as boolean })).rejects.toThrow('SUBPACK_INVALID');
  const v3 = inspectPack({ ...inspectZipPreview(zip), manifestText: JSON.stringify({
    format_version:3, modules:[{type:'resources'}], header:{min_engine_version:[1,26,70]},
    subpacks:[{ folder_name:'lo', memory_performance_tier:2 }, { ...hi, memory_performance_tier:1 }],
  }) });
  expect(v3.subpacks.validSubpacks).toMatchObject([
    { folderName:'lo', name:'lo', memoryPerformanceTier:2 }, { folderName:'hi', memoryPerformanceTier:1 },
  ]);
});

it('accepts a directory evidenced by a marker without inflating the marker or inventing a layer from an unsafe path', async () => {
  const zip = archive([hi,lo], { [stone]:base, 'subpacks/hi/.gitkeep':new Uint8Array(), 'subpacks/lo/../':new Uint8Array() });
  const preview = inspectZipPreview(zip);
  expect(preview.fileKeys).toHaveLength(2);
  expect(inspectPack(preview).subpacks.validSubpacks).toMatchObject([{ folderName:'hi' }]);
  const { out,report } = await run(zip);
  expect(report.subpack).toMatchObject({ folderName:'hi' });
  expect(report.totalFiles).toBe(2);
  expect(out[target + 'stone.png']).toEqual(base);
});

it('rejects colliding layer paths and ignores declarations inside a layer', async () => {
  for (const reverse of [false,true]) {
    const bad = archive([lo,hi], { ...layers, 'subpacks/hi/textures/blocks/STONE.png':low }, reverse);
    const { report, out } = await run(bad);
    expect(report.subpack).toMatchObject({ folderName:'lo' });
    expect(report.invalidSubpacks).toEqual([{ folderName:'hi',reason:'subpackAmbiguous' }]);
    expect(out[target + 'stone.png']).toEqual(low);
    const inner = archive([hi], { ...layers,'subpacks/hi/manifest.json':json({subpacks:[lo]}) }, reverse);
    const result = await run(inner);
    expect(result.out[target + 'stone.png']).toEqual(high);
    expect(result.report.details.find(d=>d.filename.endsWith('hi/manifest.json'))).toMatchObject({subpackReason:'subpackInvalid',status:'skipped'});
  }
});

it.each([false, true])('resolves GUI and animation pixels, timing and report paths from one layer (reverse %s)', async reverse => {
  const image = 'textures/blocks/anim_fletch_top.png';
  const timeline = 'textures/flipbook_textures.json';
  const heart = 'textures/ui/heart.png';
  const files: Files = { [dirt]: base };
  for (const [prefix, id] of [['', 11], ['subpacks/hi/', 55], ['subpacks/lo/', 99]] as const) {
    files[prefix + image] = encodeRgbaToPngSync(16, 48, new Uint8Array(16 * 48 * 4).fill(id));
    files[prefix + timeline] = json([{ atlas_tile: 'fletching_table_top', flipbook_texture: image.slice(0, -4),
      ticks_per_frame: id, frames: [2, 0, 1] }]);
    files[prefix + heart] = mark(id, 9);
  }
  const zip = archive([hi, lo], files, reverse);
  for (const [folder, id] of [['hi', 55], ['lo', 99], [null, 11]] as const) {
    const { out, report } = await run(zip, { enableGuiConversion: true, selectedSubpackFolder: folder, extractBaseOnly: !folder });
    const prefix = folder ? 'subpacks/' + folder + '/' : '';
    const output = target + 'fletching_table_top.png';
    expect(out[output]).toEqual(files[prefix + image]);
    expect(JSON.parse(strFromU8(out[output + '.mcmeta'])).animation).toMatchObject({ frametime: id, frames: [2, 0, 1] });
    expect(out['assets/minecraft/textures/gui/sprites/hud/heart/full.png']).toEqual(files[prefix + heart]);
    expect(report.details.find(d => d.outputPath === output)?.filename).toBe(root + prefix + image);
    expect(report.details.filter(d => d.subpackReason)).toHaveLength(6);
  }
});

it.each([false, true])('ignores malformed evidence before checking folder conflicts (reverse %s)', async reverse => {
  for (const [id, other] of [['hi', 'HI'], ['HI', 'hi']]) {
    const zip = archive([{ folder_name: id }], {
      [stone]: base, ['subpacks/' + id + '/' + stone]: high,
      ['subpacks/' + other + '/./junk.png']: low,
      ['subpacks/' + other + '/a//b/']: new Uint8Array(),
    }, reverse);
    const preview = inspectPack(inspectZipPreview(zip)).subpacks;
    expect(preview.validSubpacks.map(s => s.folderName)).toEqual([id]);
    expect(preview.invalidFolders).toEqual([]);
    const { out, report } = await run(zip);
    expect(out[target + 'stone.png']).toEqual(high);
    expect(report.subpack).toMatchObject({ folderName: id });
    const conflict = archive([{folder_name:id}], {
      [stone]:base, ['subpacks/' + id + '/' + stone]:high, ['subpacks/' + other + '/' + dirt]:low,
    }, reverse);
    await expect(run(conflict)).rejects.toThrow('SUBPACK_MISSING');
  }
});

it('keeps a leading ZIP current-directory prefix outside the layer path', async () => {
  for (const prefix of ['./', './wrapper/']) {
    const zip = archive([hi], { ...layers, 'subpacks/HI/./junk.png':low }, false, prefix);
    expect(inspectZipPreview(zip).root).toBe(prefix);
    expect((await run(zip)).out[target + 'stone.png']).toEqual(high);
    const same = await run(zip, { direction:'bedrock-to-bedrock', bedrockVersionId:'1.26.60' });
    expect(same.out['subpacks/hi/' + stone]).toEqual(high);
    expect(Object.keys(same.out).some(p => p.includes('/./'))).toBe(false);
  }
});

it('classifies reserved folder names separately from missing directories', async () => {
  const zip = archive([hi, ...['__proto__', 'constructor', 'prototype', 'absent'].map(folder_name => ({ folder_name }))], layers);
  const preview = inspectPack(inspectZipPreview(zip)).subpacks;
  expect(preview.invalidFolders.map(f => f.reason)).toEqual([
    'subpackInvalid', 'subpackInvalid', 'subpackInvalid', 'subpackMissing',
  ]);
  expect((await run(zip)).report.invalidSubpacks).toEqual(preview.invalidFolders);
});

it.each([true,false])('exports only valid empty Bedrock directories in stable order (reverse %s)', async reverse => {
  const zip = archive([lo, hi, { folder_name:'bad' }], {
    [stone]: base, 'subpacks/hi/': new Uint8Array(), 'subpacks/lo/sub/': new Uint8Array(),
    'subpacks/bad/./': new Uint8Array(), 'subpacks/bad/a//b/': new Uint8Array(),
    'subpacks/bad/./.gitkeep': new Uint8Array(),
  }, reverse);
  const good = ['subpacks/hi/', 'subpacks/lo/sub/'];
  expect(inspectZipPreview(zip).directoryKeys.sort()).toEqual(good.map(path => root + path));
  const { out } = await run(zip, { direction:'bedrock-to-bedrock', bedrockVersionId:'1.26.60' });
  expect(Object.keys(out).filter(k => k.startsWith('subpacks/'))).toEqual(good);
});

const selected = 'subpacks/hi/';
const tile = 'textures/blocks/stone';
const alt = 'textures/block/stone';
const tga = (id: number, w = 16, h = w) => encodeRgbaToTgaSync(w, h, new Uint8Array(w * h * 4).fill(id));
const red = (image: Uint8Array) => decodePngToRgbaSync(image)!.rgba[0];

it.each([false, true])('resolves a layered image before reading color, material, animation and UI (reverse %s)', async reverse => {
  const strip = 'textures/blocks/anim_fletch_top';
  const zip = archive([hi], {
    [stone]: base, [selected + tile + '.tga']: tga(55),
    [selected + tile + '.texture_set.json']: json({ 'minecraft:texture_set': {
      color: 'stone', normal: 'channel', metalness_emissive_roughness: 'metric',
    } }),
    'textures/blocks/channel.png': mark(17), [selected + 'textures/blocks/channel.tga']: tga(67),
    'textures/blocks/metric.png': mark(21), [selected + 'textures/blocks/metric.tga']: tga(77),
    [strip + '.png']: base, [selected + strip + '.tga']: tga(80, 16, 48),
    'textures/flipbook_textures.json': json([{atlas_tile:'fletching_table_top', flipbook_texture:strip, ticks_per_frame:7, frames:[2,0,1]}]),
    'textures/ui/heart.png': mark(11, 9), [selected + 'textures/ui/heart.tga']: tga(85, 9),
    [dirt]: base, [selected + 'textures/blocks/dirt.tga']: tga(78),
    'textures/blocks/grass_side_snowed.png': base, [selected + 'textures/blocks/grass_side_snowed.tga']: tga(0),
  }, reverse);
  for (const pbr of [false, true]) {
    const {out, report} = await run(zip, {enablePbrConversion:pbr, enableGuiConversion:true});
    expect(red(out[target + 'stone.png'])).toBe(55);
    expect(red(out[target + 'grass_block_snow.png'])).toBe(78);
    expect(red(out['assets/minecraft/textures/gui/sprites/hud/heart/full.png'])).toBe(85);
    expect(red(out[target + 'fletching_table_top.png'])).toBe(80);
    expect(JSON.parse(strFromU8(out[target + 'fletching_table_top.png.mcmeta'])).animation).toMatchObject({frametime:7, frames:[2,0,1]});
    if (pbr) {
      expect(red(out[target + 'stone_n.png'])).toBe(67);
      expect(red(out[target + 'stone_s.png'])).toBe(255 - 77);
    } else {
      expect(out[target + 'stone_n.png']).toBeUndefined();
      expect(out[target + 'stone_s.png']).toBeUndefined();
    }
    const held = report.details.find(d => d.filename === root + stone)!;
    expect(held).toMatchObject({status:'skipped',warning:true});
    expect(out[held.outputPath!]).toEqual(base);
    expect(held.reason).toContain(root + selected + tile + '.tga');
  }
  expect((await run(zip, {extractBaseOnly:true})).out[target + 'stone.png']).toEqual(base);
});

it('prefers the documented extension, not the layer name, and warns on an unreadable override', async () => {
  const zip = archive([hi], {[tile+'.tga']:tga(19), [selected+stone]:high});
  const {out, report} = await run(zip);
  expect(red(out[target+'stone.png'])).toBe(19);
  const held = report.details.find(d => d.filename === root+selected+stone)!;
  expect(held.warning).toBe(true);
  expect(out[held.outputPath!]).toEqual(high);
  const bad = await run(archive([hi], {[stone]:base, [selected+tile+'.tga']:new Uint8Array([1])}));
  expect(bad.out[target+'stone.png']).toEqual(base);
  expect(bad.report.details.find(d=>d.filename.endsWith('stone.tga'))).toMatchObject({warning:true, status:'skipped'});
});

it.each([false, true])('binds stone and its maps to the referenced atlas path, including explicit overrides (reverse %s)', async reverse => {
  const material = (path: string, n: number) => ({
    [path+'.png']: mark(n),
    [path+'.texture_set.json']: json({ 'minecraft:texture_set': {color:'stone',normal:'stone_normal'} }),
    [path+'_normal.png']: mark(n+1),
  });
  for (const pluralInLayer of [true,false]) {
    const files = {...material((pluralInLayer ? selected : '')+tile,45), ...material((pluralInLayer ? '' : selected)+alt,80)};
    for (const custom of [true,false]) {
      const zip = archive([hi], {...files, ...custom && {
        [selected+'textures/terrain_texture.json']:json({texture_data:{flattened_stone:{textures:alt}}}),
      }}, reverse);
      const {out,report} = await run(zip, {enablePbrConversion:true});
      const n = custom ? 80 : 45;
      expect(red(out[target+'stone.png'])).toBe(n);
      expect(red(out[target+'stone_n.png'])).toBe(n+1);
      expect(report.details.filter(d => d.status==='converted' && d.outputPath===target+'stone_n.png')).toHaveLength(1);
      const loser = (pluralInLayer === custom ? selected : '') + (custom ? tile : alt);
      for (const suffix of ['.png','_normal.png','.texture_set.json']) {
        const detail = report.details.filter(d => d.filename===root+loser+suffix);
        expect(detail).toHaveLength(1);
        expect(detail[0]).toMatchObject({status:'skipped',warning:true});
        expect(out[detail[0].outputPath!]).toEqual(files[loser+suffix]);
      }
    }
  }
});

it('reports the physical name of a layered winner when two paths reach one Java output', async () => {
  const path = selected + 'textures/blocks/candle.png';
  const {report} = await run(archive([hi], {[path]:low, 'textures/blocks/candles/candle.png':base}));
  const detail = report.details.find(d => d.filename.endsWith('candles/candle.png'))!;
  expect(detail.reason).toContain(root+path);
  expect(detail.outputPath).toBe(target+'candle.png');
});

it.each([true, false])('binds a layer texture_set color even with a direct fallback (PBR %s)', async enablePbrConversion => {
  const set = selected + tile + '.texture_set.json';
  const alias = selected + 'textures/blocks/albedo.png';
  const normal = selected + 'textures/blocks/detail.png';
  const files = { [stone]:base, [dirt]:base, [normal]:mark(79),
    [set]:json({ 'minecraft:texture_set':{ color:'albedo',normal:'detail' } }) };
  const {out,report} = await run(archive([hi], {...files, [alias]:mark(68)}), {enablePbrConversion});
  expect(red(out[target+'stone.png'])).toBe(68);
  expect(out[target+'albedo.png']).toBeUndefined();
  expect(!!out[target+'stone_n.png']).toBe(enablePbrConversion);
  const held = report.details.find(d => d.filename === root+stone)!;
  expect(held).toMatchObject({status:'skipped',warning:true});
  expect(out[held.outputPath!]).toEqual(base);

  const missing = await run(archive([hi], files), {enablePbrConversion});
  expect(missing.out[target+'stone.png']).toEqual(base);
  expect(missing.out[target+'stone_n.png']).toBeUndefined();
  for (const name of [normal,set]) {
    const detail = missing.report.details.find(d => d.filename === root+name)!;
    expect(detail).toMatchObject({status:'skipped',warning:true});
    expect(missing.out[detail.outputPath!]).toEqual(files[name]);
  }
});

it('does not infer maps for a different color when a selected PNG loses to a base TGA', async () => {
  const normal = selected + tile + '_normal.png';
  const maps = {[normal]:low};
  for (const conflict of [true,false]) {
    const {out,report} = await run(archive([hi], {...maps, [tile+'.tga']:tga(15), ...conflict && {[selected+stone]:base}}),
      {enablePbrConversion:true});
    expect(red(out[target+'stone.png'])).toBe(15);
    if (conflict) {
      expect(out[target+'stone_n.png']).toBeUndefined();
      const held = report.details.find(d => d.filename === root+normal)!;
      expect(held.warning).toBe(true);
      expect(out[held.outputPath!]).toEqual(low);
    } else {
      expect(red(out[target+'stone_n.png'])).toBe(99);
    }
  }
});

it('respects a namespaced terrain binding and preserves unresolved layer aliases', async () => {
  const files = {[dirt]:base, [stone]:base, [selected+alt+'.png']:low};
  const custom = await run(archive([hi], {...files,
    [selected+'blocks.json']: json({'minecraft:stone': {textures:'my_stone'}}),
    [selected+'textures/terrain_texture.json']: json({texture_data:{my_stone:{textures:{path:alt}}}}),
  }));
  expect(custom.out[target+'stone.png']).toEqual(low);
  for (const entry of [123, 'textures/block/missing']) {
    const {out,report} = await run(archive([hi], {...files,
      [selected+'textures/terrain_texture.json']:json({texture_data:{flattened_stone:{textures:entry}}}),
    }));
    expect(out[target+'stone.png']).toBeUndefined();
    expect(out[target+'dirt.png']).toEqual(base);
    for (const name of [stone, selected+alt+'.png']) {
      const held = report.details.find(d => d.filename === root+name)!;
      expect(held).toMatchObject({warning:true,status:'skipped'});
      expect(out[held.outputPath!]).toEqual(files[name]);
    }
  }
});

it('keeps the physical files, backup order and reasons identical when more than one format competes', async () => {
  const files = {
    [stone]:base, [selected+tile+'.tga']:tga(20),
    [dirt]:low, [selected+'textures/blocks/dirt.tga']:tga(70),
  };
  const first = await run(archive([hi],files));
  const reverse = await run(archive([hi],files,true));
  expect(first.report.details).toEqual(reverse.report.details);
  expect(Object.keys(first.out)).toEqual(Object.keys(reverse.out));
});

it.each([false, true])('does not combine an incomplete layer material with a direct fallback (PBR %s)', async enablePbrConversion => {
  const set = selected + tile + '.texture_set.json';
  const normal = selected + 'textures/blocks/detail.png';
  for (const fields of [{normal:'detail'}, {color:'stone', normal:'detail', metalness_emissive_roughness:'missing'}]) {
    const files = {[stone]:base, [normal]:low, [set]:json({'minecraft:texture_set':fields})};
    const {out,report} = await run(archive([hi], files), {enablePbrConversion});
    expect(out[target+'stone.png']).toEqual(base);
    expect(out[target+'stone_n.png']).toBeUndefined();
    expect(out[target+'detail.png']).toBeUndefined();
    for (const name of [normal, set]) {
      const held = report.details.find(d => d.filename === root+name)!;
      expect(held).toMatchObject({warning:true,status:'skipped'});
      expect(out[held.outputPath!]).toEqual(files[name]);
    }
  }
  const {out,report} = await run(archive([hi], {[stone]:base, [normal]:high, [set]:json({
    'minecraft:texture_set':{color:[68,11,9,127], normal:'detail'},
  })}), {enablePbrConversion});
  const color = decodePngToRgbaSync(out[target+'stone.png'])!;
  expect(color.width).toBe(64);
  expect([...color.rgba.slice(0,4)]).toEqual([68,11,9,127]);
  expect(!!out[target+'stone_n.png']).toBe(enablePbrConversion);
  expect(report.details.filter(d => d.filename===root+set).map(d=>d.status)).toEqual(['converted']);
  expect(out[report.details.find(d => d.filename===root+stone)!.outputPath!]).toEqual(base);
});

it('does not use a fallback block when two paths compete and the selected terrain key cannot be determined', async () => {
  for (const block of [
    {stone:{textures:'unknown_key'}},
    {stone:{textures:{up:'one',side:'two'}}},
    {stone:{textures:'flattened_stone'},'minecraft:stone':{textures:'other'}},
  ]) {
    const {out,report} = await run(archive([hi], {
      [stone]:base,[dirt]:base,[selected+alt+'.png']:low,[selected+'blocks.json']:json(block),
    }));
    expect(out[target+'dirt.png']).toEqual(base);
    expect(out[target+'stone.png']).toBeUndefined();
    expect(report.details.filter(d => d.filename.endsWith('/stone.png') && d.warning && d.outputPath)).toHaveLength(2);
  }
});

it.each([false, true])('follows base material references when only an aliased channel changes (PBR %s)', async enablePbrConversion => {
  for (const override of ['lit', 'pulse', 'metal']) {
    const dir = 'textures/blocks/';
    const {out,report} = await run(archive([hi], {
      [stone]:base, [dir+'lit.png']:mark(37), [dir+'pulse.png']:mark(39), [dir+'metal.png']:mark(41),
      [tile+'.texture_set.json']:json({'minecraft:texture_set':{color:'lit',normal:'pulse',metalness_emissive_roughness:'metal'}}),
      [selected+dir+override+'.png']:mark(89),
    }), { enablePbrConversion });
    expect(red(out[target+'stone.png'])).toBe(override==='lit' ? 89 : 37);
    expect(out[target+'lit.png']).toBeUndefined();
    expect(report.details.filter(d => d.subpackReason==='subpackOverridden')).toHaveLength(1);
    if (enablePbrConversion) {
      expect(red(out[target+'stone_n.png'])).toBe(override==='pulse' ? 89 : 39);
      expect(red(out[target+'stone_s.png'])).toBe(255-(override==='metal' ? 89 : 41));
    } else {
      expect(out[target+'stone_n.png']).toBeUndefined();
      expect(out[target+'stone_s.png']).toBeUndefined();
    }
  }
});

it.each([false, true])('does not fill a selected explicit set with unrelated suffix maps (reverse %s)', async reverse => {
  const set = selected + tile + '.texture_set.json';
  const normal = selected + tile + '_normal.png', mer = selected + tile + '_mer.png';
  const files = {[stone]:base, [dirt]:base, [normal]:low, [mer]:mark(80)};
  for (const valid of [false, true]) {
    const {out,report} = await run(archive([hi], {
      ...files, [set]:json({'minecraft:texture_set':{color:valid ? 'stone' : 'missing'}}),
    },reverse), {enablePbrConversion:true});
    expect(out[target+'stone.png']).toEqual(base);
    for (const ext of ['_n','_s']) expect(out[target+'stone'+ext+'.png']).toBeUndefined();
    for (const path of [normal,mer]) {
      const d = report.details.find(d => d.filename===root+path)!;
      expect(d).toMatchObject({status:'skipped',warning:true});
      expect(out[d.outputPath!]).toEqual(files[path]);
    }
    if (!valid) expect(report.details.find(d => d.filename===root+set)?.reason).toContain('Unmapped PBR');
  }
  const material = (color:string) => json({'minecraft:texture_set':{
    color,normal:'stone_normal',metalness_emissive_roughness:'stone_mer',
  }});
  const shared = await run(archive([hi], {...files, [set]:material('missing'),
    'textures/blocks/dirt.texture_set.json':material('dirt'),
  }, reverse), {enablePbrConversion:true});
  expect(red(shared.out[target+'dirt_n.png'])).toBe(99);
  expect(red(shared.out[target+'dirt_s.png'])).toBe(175);
  expect(shared.out[target+'stone_n.png']).toBeUndefined();
  for (const path of [normal,mer]) {
    expect(shared.report.details.filter(d=>d.filename===root+path).map(d=>d.status)).toEqual(['converted']);
  }
});

const item = 'textures/items/';
const actor = 'textures/entity/creeper/';
const apple = item + 'apple';
const creeper = actor + 'creeper';
const java = 'assets/minecraft/textures/';
const material = (color: string | number[], maps: Record<string, unknown> = { normal: 'detail' }) =>
  json({ format_version: '1.16.100', 'minecraft:texture_set': { color, ...maps } });

it.each([false, true])('keeps the physical snow definition when uniform snow needs a dirt fallback (PBR %s)', async enablePbrConversion => {
  for (const prefix of ['', selected]) for (const soil of [false, true]) {
    const path = prefix + 'textures/blocks/grass_side_snowed.texture_set.json';
    const input: Files = { [path]: material([230, 241, 255, 96], {}), [stone]: base, ...(soil && { [dirt]: low }) };
    const { out, report } = await run(archive(prefix ? [hi] : undefined, input, soil), { enablePbrConversion });
    const details = report.details.filter(d => d.filename === root + path);
    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({ status: 'converted', outputPath: target + 'grass_block_snow.png' });
    expect(out[target + 'grass_block_snow.png']).toBeDefined();
    if (soil) {
      expect(details[0].warning).toBeFalsy();
      expect(out['packbridge-originals/' + path]).toBeUndefined();
    } else {
      expect(details[0].warning).toBe(true);
      expect(details[0].reason).toContain('Approximate fallback');
      expect(out['packbridge-originals/' + path]).toEqual(input[path]);
      expect(Object.keys(out).filter(k => k.startsWith('packbridge-originals/') && k.endsWith('.png'))).toEqual([]);
    }
  }
});

it.each(['1.21.30', '1.21.60'])('does not infer atlas aliases from the preceding schema for %s', async version => {
  for (const reverse of [false, true]) for (const [folder, key, stem, result] of [
    ['blocks', 'planks', 'planks_oak', 'block/oak_planks'],
    ['blocks', 'fern', 'fern', 'block/fern'],
    ['items', 'sword', 'wood_sword', 'item/wooden_sword'],
  ]) {
    const dir = 'textures/' + folder + '/';
    const table = selected + 'textures/' + (folder === 'blocks' ? 'terrain' : 'item') + '_texture.json';
    const original = dir + stem + '.png', paint = selected + dir + 'test_color.png';
    const files = { [stone]: high, [original]: base, [paint]: low,
      [table]: json({ texture_data: { [key]: { textures: [dir + 'test_color'] } } }) };
    const unknown = await run(withEngine(version, files, reverse));
    expect(unknown.out[java + result + '.png']).toBeUndefined();
    for (const path of [original, paint]) expectPreserved(unknown, files, path);
    const known = await run(withEngine(version, files, reverse), { sourceBedrockVersionId: version === '1.21.30' ? '1.21.50' : '1.26.70' });
    if (key === 'fern' || version === '1.21.30') expect(known.out[java + result + '.png']).toEqual(low);
  }
});

it('uses an unlisted pack’s unique block reference with a warning instead of guessing an array index', async () => {
  const name = selected + 'textures/blocks/mint.png';
  const files = { [stone]: base, 'textures/blocks/fern.png': high, [name]: low,
    [selected + 'blocks.json']: json({ 'minecraft:fern': { textures: 'herb' } }),
    [selected + 'textures/terrain_texture.json']: json({ texture_data: { herb: { textures: 'textures/blocks/mint' } } }) };
  const { out, report } = await run(withEngine('1.21.60', files));
  expect(out[target + 'fern.png']).toEqual(low);
  expect(report.details.find(d => d.filename === root + name)?.reason).toContain('blocks.json');
});

it.each(['1.21.30', '1.21.60', '1.17.0', '1.26.71'])('separates a supplied oak block from an inferred planks index on %s', async version => {
  const wood = 'textures/blocks/planks_oak.png', paint = 'textures/blocks/oak_finish';
  for (const reverse of [true, false]) for (const layer of ['', selected]) {
    const image = layer + paint + '.png';
    const input = { [stone]: high, [wood]: base, [image]: low, [selected]: new Uint8Array(),
      [layer + 'textures/terrain_texture.json']: json({ texture_data: { oak_planks: { textures: paint } } }) };
    const unknown = await run(withEngine(version, input, reverse));
    for (const path of [image, wood]) expectPreserved(unknown, input, path);
    expect(unknown.out[target + 'oak_planks.png']).toBeUndefined();
    const supplied = await run(withEngine(version, {
      ...input, [layer + 'blocks.json']: json({ oak_planks: { textures: 'oak_planks' } }),
    }, reverse));
    expect(supplied.out[target + 'oak_planks.png']).toEqual(low);
    expect(supplied.report.details.find(d => d.filename === root + image)?.reason).toContain('blocks.json');
    expectPreserved(supplied, input, wood);
    expect(supplied.out[target + 'stone.png']).toEqual(high);
  }
});

it.each(['textures/particle/particles', 'textures/environment/weather'])('archives scene materials under the physical layer path for %s', async role => {
  const path = role + '.texture_set.json';
  for (const reverse of [true, false]) {
    const files = { [stone]: base, [path]: material('inactive', {}), [selected + path]: material('selected', {}),
      [selected + role + '.png']: mark(39, 128) };
    const result = await run(archive([hi], files, reverse), { enablePbrConversion: true });
    for (const key of [selected + path, selected + role + '.png']) expectPreserved(result, files, key);
    expect(result.out['packbridge-originals/' + path]).toBeUndefined();
  }
});

function expectPreserved(result: Awaited<ReturnType<typeof run>>, files: Files, path: string) {
  const details = result.report.details.filter(d => d.filename === root + path);
  expect(details).toHaveLength(1);
  expect(details[0]).toMatchObject({status:'skipped', warning:true});
  expect(details[0].outputPath).toBe('packbridge-originals/'+path);
  expect(result.out[details[0].outputPath!]).toEqual(files[path]);
}

it.each([false, true])('binds layered item and actor colors and their channels as a unit (PBR %s)', async enablePbrConversion => {
  for (const [dir, stem, dest] of [[item,apple,'item/apple'],[actor,creeper,'entity/creeper/creeper']]) {
    const direct = stem+'.png', set = selected+stem+'.texture_set.json', alias = selected+dir+'albedo.png';
    const normal = selected+dir+'detail.png', mer = dir+'metric.png', output = java+dest;
    const files = { [dirt]:base, [direct]:base, [normal]:mark(69), [mer]:mark(93),
      [set]:material('albedo',{normal:'detail',metalness_emissive_roughness:'metric'}) };
    for (const reverse of [true,false]) {
      const options = {enablePbrConversion,enableModelConversion:true};
      const good = await run(archive([hi],{...files,[alias]:mark(48)},reverse),options);
      expect(red(good.out[output+'.png'])).toBe(48);
      expect(Object.keys(good.out).some(p=>p.endsWith('/albedo.png'))).toBe(false);
      expectPreserved(good,files,direct);
      for (const [suffix,n] of [['_n',69],['_s',162]] as const) {
        const map = good.out[output+suffix+'.png'];
        if (enablePbrConversion) expect(red(map)).toBe(n);
        else expect(map).toBeUndefined();
      }
      const broken = await run(archive([hi],files,reverse),options);
      expect(broken.out[output+'.png']).toEqual(base);
      expect(broken.out[output+'_n.png']).toBeUndefined();
      expect(broken.out[output+'_s.png']).toBeUndefined();
      for (const file of [set,normal,mer]) expectPreserved(broken,files,file);
    }
  }
});

it.each([true,false])('uses shared item references, selected channels and clamped RGBA even with PBR %s', async enablePbrConversion => {
  const shared = item+'diamond.png', source = selected+item+'detail.png';
  const files = { [apple+'.png']:base, [shared]:low, [item+'detail.png']:base, [source]:mark(65),
    [apple+'.texture_set.json']:material('diamond') };
  const {out} = await run(archive([hi],files),{enablePbrConversion});
  expect(out[java+'item/diamond.png']).toEqual(low);
  expect(out[java+'item/apple.png']).toEqual(low);
  if (enablePbrConversion) expect(red(out[java+'item/apple_n.png'])).toBe(65);
  const uniform = await run(archive([hi],{...files,[apple+'.texture_set.json']:material([300,31,-1,170])}),{enablePbrConversion});
  expect([...decodePngToRgbaSync(uniform.out[java+'item/apple.png'])!.rgba.slice(0,4)]).toEqual([255,31,0,170]);
});

it.each([false,true])('resolves duplicate referenced actor and particle images before the sheet readers (reverse %s)', async reverse => {
  for (const [stem,dest,w,h] of [
    [creeper,'entity/creeper/creeper',64,32], ['textures/particle/particles','particle/heart',128,128],
    ['textures/particle/straw_bed_particle','block/straw_bed_particle',16,16],
  ] as const) {
    const png = stem+'.png', source = selected+stem+'.tga';
    for (const broken of [false,true]) {
      const files = { [dirt]:base,[png]:encodeRgbaToPngSync(w,h,new Uint8Array(w*h*4).fill(11)),
        [source]:broken ? strToU8('unreadable') : tga(69,w,h) };
      const result = await run(archive([hi],files,reverse), {enableModelConversion:true});
      expect(red(result.out[java+dest+'.png'])).toBe(broken?11:69);
      expectPreserved(result,files,broken?source:png);
    }
  }
  const ghost = 'textures/particle/mystery';
  const files = { [dirt]:base, [ghost+'.png']:base, [selected+ghost+'.tga']:tga(43) };
  const unknown = await run(archive([hi],files,reverse));
  for (const name of [ghost+'.png',selected+ghost+'.tga']) expectPreserved(unknown,files,name);
  expect(unknown.out[java+'particle/mystery.png']).toBeUndefined();
});

it('does not activate an actor when models are disabled or append a losing implicit map', async () => {
  const normal = creeper+'_normal.png', files = {[stone]:base,[creeper+'.png']:base,[selected+creeper+'.tga']:tga(56),[normal]:low};
  for (const on of [undefined,false,true]) {
    const result = await run(archive([hi],files),{enableModelConversion:on,enablePbrConversion:true});
    expect(!!result.out[java+'entity/creeper/creeper.png']).toBe(!!on);
    expect(result.out[java+'entity/creeper/creeper_n.png']).toBeUndefined();
    if (on) expectPreserved(result,files,normal);
  }
});

function withEngine(version: string, files: Files, reverse = false) {
  return archive([hi], { ...files, 'manifest.json':json({ format_version:2,
    header:{ name:'Probe',min_engine_version:version.split('.').map(Number) },modules:[{type:'resources'}],subpacks:[hi] }) }, reverse);
}

it.each(['1.16.0','1.16.99','1.16.100','1.16.200'])('does not activate later texture sets or mix fallback maps on %s', async version => {
  const set = selected+tile+'.texture_set.json', map = selected+'textures/blocks/detail.png';
  for (const supplied of [false,true]) {
    const alias = selected+'textures/blocks/paint.png';
    const files = {[stone]:base, [map]:low, [set]:material('paint'), ...supplied && {[alias]:mark(73)}};
    const result = await run(withEngine(version,files),{enablePbrConversion:true});
    const valid = supplied && Number(version.split('.')[2])>=100;
    expect(red(result.out[target+'stone.png'])).toBe(valid?73:11);
    expect(!!result.out[target+'stone_n.png']).toBe(valid);
    if (!valid) {
      for (const file of [set,map,...supplied?[alias]:[]]) expectPreserved(result,files,file);
      if (supplied) expect(result.report.details.find(d=>d.filename===root+set)?.reason).toContain('1.16.100');
    }
  }
});

it.each(['1.21.30','1.21.60','1.17.0','1.26.71'])('requires a complete input binding on unsampled %s', async version => {
  const key = version==='1.21.60' || version==='1.26.71'?'flattened_stone':'stone';
  const table = selected+'textures/terrain_texture.json', path = selected+alt+'.png';
  const files = {[stone]:base,[dirt]:base,[path]:low,[table]:json({texture_data:{[key]:{textures:alt}}})};
  for (const reverse of [true,false]) {
    const held = await run(withEngine(version,files,reverse));
    expect(held.out[target+'stone.png']).toBeUndefined();
    for (const file of [stone,path]) expectPreserved(held,files,file);
    const bound = await run(withEngine(version,{...files,[selected+'blocks.json']:json({'minecraft:stone':{textures:key}})},reverse));
    expect(bound.out[target+'stone.png']).toEqual(low);
    expectPreserved(bound,files,stone);
    expect(bound.report.details.find(d=>d.filename===root+path)?.reason).toContain('blocks.json');
  }
});

it.each(['26.4.0','1.12.2'])('composites snow against the actual Java dirt winner for %s', async javaVersionId => {
  const dir = java+(javaVersionId==='1.12.2'?'blocks/':'block/');
  const snow = 'textures/blocks/grass_side_snowed.png';
  const path = dir+(javaVersionId==='1.12.2'?'grass_side_snowed':'grass_block_snow')+'.png';
  const files = { [dirt]:base,[snow]:mark(0) };
  for (const variant of [
    { [selected+'textures/block/dirt.png']:low, [selected+'textures/terrain_texture.json']:json({texture_data:{flattened_dirt:{textures:'textures/block/dirt'}}}) },
    { [selected+'textures/blocks/paint.png']:low, [selected+'textures/blocks/dirt.texture_set.json']:material('paint',{}) },
  ]) for (const reverse of [false,true]) {
    const {out} = await run(archive([hi],{...files,...variant},reverse),{javaVersionId});
    expect(out[dir+'dirt.png']).toEqual(low);
    expect(red(out[path])).toBe(99);
  }
});

it.each([false,true])('uses the layered alias before padding the zombie and its maps (PBR %s)', async enablePbrConversion => {
  const dir = 'textures/entity/zombie/', slot = dir+'zombie.png', alias = selected+dir+'paint.tga';
  const set = selected+dir+'zombie.texture_set.json', normal = dir+'detail.png';
  for (const withDirect of [true,false]) {
    const files: Files = {
      [dirt]:base, [alias]:tga(82,64,32), [set]:material('paint'), [normal]:encodeRgbaToPngSync(64,32,new Uint8Array(64*32*4).fill(91)),
      ...withDirect && { [slot]:base },
    };
    const result = await run(archive([hi],files),{enablePbrConversion,enableModelConversion:true});
    const dest = java+'entity/zombie/zombie';
    const up = decodePngToRgbaSync(result.out[dest+'.png'])!;
    expect([up.width,up.height,up.rgba[0],up.rgba.at(-1)]).toEqual([64,64,82,0]);
    const map = result.out[dest+'_n.png'];
    if (enablePbrConversion) expect(red(map)).toBe(91);
    else expect(map).toBeUndefined();
    if (withDirect) expectPreserved(result,files,slot);
    expect(result.report.details.find(d=>d.outputPath===dest+'.png')?.filename).toBe(root+alias);
    expect(result.out[java+'entity/zombie/paint.png']).toBeUndefined();
  }
});

it('keeps the original set and maps on a broken alias, unsupported item height, or old implicit map', async () => {
  const role = apple+'.png', set = selected+apple+'.texture_set.json', detail = selected+item+'detail.png';
  const alias = selected+item+'tint.tga';
  for (const [image, fields] of [
    [strToU8('unreadable'),{normal:'detail'}], [tga(46),{heightmap:'detail'}],
  ] as const) {
    const files = { [role]:base, [set]:material('tint',fields), [detail]:low, [alias]:image };
    const result = await run(archive([hi],files),{enablePbrConversion:true});
    expect(result.out[java+'item/apple.png']).toEqual(base);
    expect(result.out[java+'item/apple_n.png']).toBeUndefined();
    for (const f of [set,detail,alias]) expectPreserved(result,files,f);
  }
  const map = selected+apple+'_normal.png', files = {[role]:base,[map]:low};
  const result = await run(withEngine('1.16.0',files),{enablePbrConversion:true});
  expectPreserved(result,files,map);
  expect(result.out[java+'item/apple_n.png']).toBeUndefined();
});

it('does not treat a channel shared with another valid set as lost', async () => {
  const channel = selected+item+'detail.png';
  const files = { [item+'diamond.png']:low, [channel]:mark(77), [apple+'.png']:base,
    [selected+item+'diamond.texture_set.json']:material('diamond'),
    [selected+apple+'.texture_set.json']:material('absent') };
  const {out,report} = await run(archive([hi],files),{enablePbrConversion:true});
  expect(red(out[java+'item/diamond_n.png'])).toBe(77);
  expect(out[java+'item/apple_n.png']).toBeUndefined();
  expect(report.details.filter(d=>d.filename===root+channel).map(d=>d.status)).toEqual(['converted']);
});

it('uses a matching channel only, retaining an incompatible normal without claiming its application', async () => {
  const channel = selected+item+'detail.png', set = selected+apple+'.texture_set.json';
  const files = {[apple+'.png']:base, [channel]:high, [selected+item+'paint.png']:low,[set]:material('paint')};
  const result = await run(archive([hi],files),{enablePbrConversion:true});
  expect(result.out[java+'item/apple.png']).toEqual(low);
  expect(result.out[java+'item/apple_n.png']).toBeUndefined();
  expectPreserved(result,files,channel);
  expect(result.report.details.find(d=>d.filename===root+set)?.reason).not.toContain('applied to _s/_n');
});

it('requires a unique terrain reference, and does not composite against a held or missing dirt candidate', async () => {
  const name = selected+'textures/blocks/paint.png', table = selected+'textures/terrain_texture.json';
  const snow = 'textures/blocks/grass_side_snowed.png';
  const both = { dirt:{textures:'tile'}, 'minecraft:dirt':{textures:'tile'} };
  const path = 'textures/blocks/paint';
  for (const [key,value,blocks] of [
    ['flattened_dirt',path,{}], ['tile',[path,'textures/blocks/dirt'],{dirt:{textures:'tile'}}], ['tile',path,both],
  ] as const) {
    const files = { [stone]:mark(38), [dirt]:base, [snow]:mark(0), [name]:low,
      [table]:json({texture_data:{[key]:{textures:value}}}), 'blocks.json':json(blocks) };
    const result = await run(withEngine('1.21.60',files));
    expect(result.out[target+'dirt.png']).toBeUndefined();
    for (const file of [dirt,name]) expectPreserved(result,files,file);
    const detail = result.report.details.find(d=>d.filename===root+snow);
    expect(detail).toMatchObject({warning:true});
    expect(detail?.reason).toContain('Approximate fallback');
    expect(result.out['packbridge-originals/'+snow]).toEqual(files[snow]);
  }
});

it('keeps a shared material image reachable under each explicitly bound item name', async () => {
  const path = item+'detail', color = selected+item+'tint.png';
  const files = {
    [selected+'textures/item_texture.json']:json({ texture_data:{diamond:{textures:path},iron_ingot:{textures:path}} }),
    [apple+'.png']:base, [selected+apple+'.texture_set.json']:material('tint'),
    [color]:mark(45), [selected+path+'.png']:low,
  };
  for (const enablePbrConversion of [true,false]) {
    const {out} = await run(archive([hi],files),{enablePbrConversion});
    expect(red(out[java+'item/apple.png'])).toBe(45);
    for (const id of ['diamond','iron_ingot']) expect(out[java+'item/'+id+'.png']).toEqual(low);
    for (const id of ['detail','tint']) expect(out[java+'item/'+id+'.png']).toBeUndefined();
    expect(!!out[java+'item/apple_n.png']).toBe(enablePbrConversion);
  }
});

it('resolves a channel-only overlay before selecting an actor color, even if the base TGA wins', async () => {
  const map = selected+actor+'detail.png', direct = creeper+'.png';
  const files = { [direct]:base, [creeper+'.texture_set.json']:material('paint'),
    [actor+'paint.png']:low, [map]:mark(43), [actor+'detail.tga']:tga(71) };
  const result = await run(archive([hi],files),{enablePbrConversion:true,enableModelConversion:true});
  expect(result.out[java+'entity/creeper/creeper.png']).toEqual(low);
  expect(red(result.out[java+'entity/creeper/creeper_n.png'])).toBe(71);
  for (const key of [direct,map]) expectPreserved(result,files,key);
});

it('preserves incompatible MER and MERS definitions instead of assigning either to a fallback', async () => {
  const stem = selected+item, set = selected+apple+'.texture_set.json';
  const files = { [apple+'.png']:base, [stem+'tint.png']:low, [stem+'a.png']:mark(81), [stem+'b.png']:mark(82),
    [set]:material('tint',{metalness_emissive_roughness:'a',metalness_emissive_roughness_subsurface:'b'}) };
  const result = await run(archive([hi],files),{enablePbrConversion:true});
  expect(result.out[java+'item/apple.png']).toEqual(base);
  expect(result.out[java+'item/apple_s.png']).toBeUndefined();
  for (const name of Object.keys(files).filter(name=>name.startsWith(selected))) expectPreserved(result,files,name);
});

it('checks the input actor reference before deciding between two formats of an unknown image', async () => {
  const role = 'textures/entity/custom/animal', direct = role+'.png', other = selected+role+'.tga';
  const images = { [stone]:base, [direct]:base, [other]:tga(59) };
  const options = {enableModelConversion:true};
  const held = await run(archive([hi],images),options);
  for (const key of [direct,other]) expectPreserved(held,images,key);
  const metadata = { 'minecraft:client_entity':{ description:{ identifier:'custom:animal',textures:{default:role} } } };
  const bound = await run(archive([hi],{...images,'entity/animal.entity.json':json(metadata)}),options);
  expect(red(bound.out[java+'entity/custom/animal.png'])).toBe(59);
  expectPreserved(bound,images,direct);
});

it('warns and preserves both dirt originals if the selected terrain alias is unreadable', async () => {
  const name = selected+'textures/block/dirt.tga', snow = 'textures/blocks/grass_side_snowed.png';
  const files = { [stone]:low, [dirt]:base, [snow]:mark(0), [name]:new Uint8Array([2,3,4]),
    [selected+'textures/terrain_texture.json']:json({texture_data:{flattened_dirt:{textures:'textures/block/dirt'}}}) };
  const result = await run(archive([hi],files));
  expect(result.out[target+'dirt.png']).toBeUndefined();
  for (const key of [dirt,name]) expectPreserved(result,files,key);
  expect(result.report.details.find(d=>d.filename===root+snow)?.reason).toContain('Approximate fallback');
  expect(result.out['packbridge-originals/'+snow]).toEqual(files[snow]);
});

it('finishes progress at the physical input count for a virtual actor color', async () => {
  const alias = selected+actor+'paint.png';
  const pack = archive([hi],{[stone]:base, [alias]:low, [selected+creeper+'.texture_set.json']:material('paint',{})});
  const samples: number[][] = [];
  const {report} = await convertBuffer(pack,'alias.mcpack',{
    direction:'bedrock-to-java',javaVersionId:'26.4.0',bedrockVersionId:'1.26.70',
    enableGuiConversion:false,enableAudioReencode:false,enableModelConversion:true,
  },(n,total)=>samples.push([n,total]));
  expect(report.totalFiles).toBe(4);
  expect(report.details.find(d=>d.outputPath===java+'entity/creeper/creeper.png')?.filename).toBe(root+alias);
  expect(samples.at(-1)).toEqual([4,4]);
});

const flame = 'textures/blocks/fire_', book = 'textures/flipbook_textures.json';
const burning = (tag: number, frames = 32) => {
  const rgba = new Uint8Array(16 * 16 * frames * 4);
  for (let p = 0; p < rgba.length; p += 4) rgba.set([tag, (p >> 2) % 16, p >> 10, p % 12 ? 221 : 0], p);
  return encodeRgbaToPngSync(16, 16 * frames, rgba);
};

it.each(['26.4.0', '1.12.2'])('keeps the active Bedrock fire binding, source layer and phase for %s', async javaVersionId => {
  for (const reverse of [false, true]) for (const layer of [selected, '']) {
    const files: Files = { [stone]: base };
    for (const i of [0,1]) {
      files[layer+flame+i+'.png'] = burning(12);
      files[selected+flame+'layer_'+i+'.png'] = burning(90+i,16);
    }
    const result = await run(withEngine('1.21.0',files,reverse), { javaVersionId });
    for (const i of [0,1]) {
      const alias = selected+flame+'layer_'+i+'.png';
      const path = (javaVersionId === '1.12.2' ? java+'blocks/fire_layer_' : target+'fire_')+i+'.png';
      const active = layer+flame+i+'.png';
      expect(result.out[path]).toEqual(files[active]);
      expect(result.report.details.find(d=>d.outputPath===path)).toMatchObject({filename:root+active,status:'converted'});
      expectPreserved(result,files,alias);
      const animation = JSON.parse(strFromU8(result.out[path+'.mcmeta'])).animation;
      expect(animation.frames ?? Array.from({length:32},(_,k)=>k)).toEqual(Array.from({length:32},(_,k)=>(k+(i?0:16))%32));
    }
  }
});

it.each(['atlas','flipbook','base','both','only-map'])('keeps the active fire image and map together (%s)', async mode => {
  const direct=flame+'0', alias=flame+'layer_0';
  const active = mode === 'base' || mode === 'both' || mode === 'only-map' ? direct : alias;
  for (const reverse of [false,true]) {
    const files: Files = {
      [direct+'.png']:burning(15,3), [direct+'_normal.png']:burning(41,3),
      [(mode==='only-map'?'':selected)+alias+'.png']:burning(89,3),
      [selected+alias+'_normal.png']:burning(182,3), [stone]:base,
    };
    if (mode==='atlas') files[selected+'textures/terrain_texture.json']=json({texture_data:{fire_0:{textures:alias}}});
    if (mode==='both') files[selected+direct+'.png']=burning(85,3);
    if (mode==='flipbook'||mode==='base') files[selected+book]=json([{flipbook_texture:active,atlas_tile:'fire_0',frames:[2,1,0],ticks_per_frame:5}]);
    const {out} = await run(archive([hi],files,reverse),{enablePbrConversion:true});
    const dest=target+'fire_0';
    expect(decodePngToRgbaSync(out[dest+'.png'])!.rgba[0]).toBe(active===alias?89:mode==='both'?85:15);
    expect(decodePngToRgbaSync(out[dest+'_n.png'])!.rgba[0]).toBe(active===alias?182:41);
    if (mode==='flipbook'||mode==='base') for(const suffix of ['','_n']) {
      expect(JSON.parse(strFromU8(out[dest+suffix+'.png.mcmeta'])).animation).toEqual({frames:[2,1,0],frametime:5});
    }
    expect(out[target+'fire_layer_0.png']).toBeUndefined();
  }
});

it('does not substitute another strip for a missing or ambiguous fire binding',async()=>{
  const direct=flame+'1.png',alias=selected+flame+'layer_1.png';
  for(const names of [['missing'],['fire_layer_1','fire_1']]){
    const files:Files = {[stone]:base,[direct]:burning(14),[alias]:burning(91),
      [selected+book]:json(names.map(name=>({flipbook_texture:'textures/blocks/'+name,atlas_tile:'fire_1'})))};
    const res=await run(archive([hi],files));
    expect(res.out[target+'fire_1.png']).toBeUndefined();
    expect(res.out[target+'fire_1.png.mcmeta']).toBeUndefined();
    for(const f of [direct,alias]) expectPreserved(res,files,f);
  }
});

it.each([false, true])('uses the same explicit uniform for snowy grass at root and in a layer (PBR %s)', async enablePbrConversion => {
  const stem = 'textures/blocks/grass_side_snowed';
  const definition = material([117, 231, 250, 99], {});
  const dest = target + 'grass_block_snow.png';
  for (const prefix of ['', selected]) for (const soil of [false, true]) {
    const image = prefix + stem + '.png';
    const set = prefix + stem + '.texture_set.json';
    const files = { [set]: definition, [image]: high, [stone]: base, ...(soil && { [dirt]: low }) };
    const result = await run(archive(prefix ? [hi] : undefined, files, soil), { enablePbrConversion });
    expectPreserved(result, files, image);
    const detail = result.report.details.filter(d => d.filename === root + set);
    expect(detail).toMatchObject([{ status: 'converted', outputPath: dest }]);
    if (soil) {
      const snow = decodePngToRgbaSync(result.out[dest])!;
      expect(Array.from(snow.rgba.slice(0, 4))).toEqual([106, 150, 158, 255]);
      expect(detail[0].warning).toBeFalsy();
    } else {
      expect(detail[0].reason).toContain('Approximate fallback');
      expect(result.out['packbridge-originals/' + set]).toEqual(definition);
    }
  }
});

it('reads the four-channel ARGB color and keeps a real snow image when an explicit set is invalid', async () => {
  const stem = 'textures/blocks/grass_side_snowed';
  const dest = target + 'grass_block_snow.png';
  for (const prefix of ['', selected]) {
    const image = prefix + stem + '.png', set = prefix + stem + '.texture_set.json';
    const input = { [image]: high, [dirt]: low };
    const runSet = (definition: Uint8Array) => run(archive(prefix ? [hi] : undefined, { ...input, [set]: definition }));
    const direct = await run(archive(prefix ? [hi] : undefined, input));
    const argb = await runSet(material('#6375e7fa', {}));
    expect(Array.from(decodePngToRgbaSync(argb.out[dest])!.rgba.slice(0, 4))).toEqual([106, 150, 158, 255]);
    for (const invalid of [material([1, 2, 3], {}), material([117, 231, 250, 99], { normal: 'absent' })]) {
      const result = await runSet(invalid);
      expect(result.out[dest]).toEqual(direct.out[dest]);
      expectPreserved(result, { [set]: invalid }, set);
    }
  }
});

it('blends uniform snow on the actual dirt grid unless an authored channel fixes the size', async () => {
  const snow = 'textures/blocks/grass_side_snowed';
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) pixels.set([i % 2 ? 199 : 19, 51, 201, 255], i * 4);
  const soil = encodeRgbaToPngSync(32, 32, pixels);
  const dest = target + 'grass_block_snow.png';
  for (const layer of ['', selected]) for (const reverse of [false, true]) {
    const path = layer + (reverse ? snow.toUpperCase() : snow);
    const convert = (maps: Record<string, unknown>, channels: Files = {}) => run(archive(layer ? [hi] : undefined, {
      [dirt]: low,
      [layer + 'textures/blocks/paint.png']: soil,
      [layer + 'textures/blocks/dirt.texture_set.json']: material('paint', {}),
      ...channels, [path + '.png']: high,
      [path + '.texture_set.json']: material([117, 231, 250, 99], maps),
    }, reverse), { enablePbrConversion: true });
    const { out } = await convert({ metalness_emissive_roughness: [0, 0, 0] });
    const result = decodePngToRgbaSync(out[dest])!;
    expect(result.width).toBe(32);
    expect(Array.from(result.rgba.slice(0, 8))).toEqual([57, 121, 220, 255, 167, 121, 220, 255]);
    expect(decodePngToRgbaSync(out[target + 'grass_block_snow_s.png'])?.width).toBe(32);
    const fixed = await convert({ normal: 'detail' }, { [layer + 'textures/blocks/detail.png']: high });
    expect(decodePngToRgbaSync(fixed.out[dest])?.width).toBe(64);
    expect(decodePngToRgbaSync(fixed.out[target + 'grass_block_snow_n.png'])?.width).toBe(64);
  }
});

it('applies an explicit uniform over direct colors at either layer and preserves unresolved actor sets', async () => {
  for (const prefix of ['', selected]) for (const reverse of [false, true]) for (const enablePbrConversion of [false, true]) {
    const files = {
      [prefix + stone]: base, [prefix + 'textures/blocks/stone.texture_set.json']: material([91, 61, 72, 82]),
      [prefix + 'textures/blocks/detail.png']: high,
      [prefix + apple + '.png']: low, [prefix + apple + '.texture_set.json']: material('#52764146', {}),
      [prefix + creeper + '.png']: base, [prefix + creeper + '.texture_set.json']: material([110, 33, 12, 0], {}),
    };
    const result = await run(archive(prefix ? [hi] : undefined, files, reverse),
      { enableModelConversion: true, enablePbrConversion });
    const rock = decodePngToRgbaSync(result.out[target + 'stone.png'])!;
    expect(rock.width).toBe(64);
    expect(Array.from(rock.rgba.slice(0, 4))).toEqual([91, 61, 72, 82]);
    expect(!!result.out[target + 'stone_n.png']).toBe(enablePbrConversion);
    expect(Array.from(decodePngToRgbaSync(result.out[java + 'item/apple.png'])!.rgba.slice(0, 4))).toEqual([118, 65, 70, 82]);
    expect(result.out[java + 'entity/creeper/creeper.png']).toEqual(base);
    for (const path of [stone, apple + '.png', creeper + '.texture_set.json']) expectPreserved(result, files, prefix + path);
  }
});

it('keeps both physical fallbacks of a constant material without activating a single clock frame', async () => {
  const tga = encodeRgbaToTgaSync(16, 16, new Uint8Array(16 * 16 * 4).fill(152));
  for (const prefix of ['', selected]) for (const reverse of [false, true]) {
    const dial = prefix + 'textures/items/clock_item';
    const files = {
      [prefix + stone]: low, [prefix + 'textures/blocks/stone.tga']: tga,
      [prefix + 'textures/blocks/stone.texture_set.json']: material([83, 23, 45, 40], {}),
      [dial + '.png']: high, [dial + '.texture_set.json']: material([83, 33, 74, 110], {}),
    };
    const result = await run(archive(prefix ? [hi] : undefined, files, reverse));
    expect(Array.from(decodePngToRgbaSync(result.out[target + 'stone.png'])!.rgba.slice(0, 4))).toEqual([83, 23, 45, 40]);
    expect(result.out[java + 'item/clock_item.png']).toBeUndefined();
    for (const path of [prefix + stone, prefix + 'textures/blocks/stone.tga', dial + '.texture_set.json']) {
      expectPreserved(result, files, path);
    }
  }
});
