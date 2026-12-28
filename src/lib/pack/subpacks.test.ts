import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { inspectPack } from './pack-input';
import { encodeRgbaToPngSync, decodePngToRgbaSync } from './processors/image';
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
