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
