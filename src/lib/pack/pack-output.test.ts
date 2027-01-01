import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { getTranslation } from '../i18n';
import { zeroConversionMessage } from '../report-diagnostics';
import { convertBuffer } from './convert-core';
import { mapJavaLangEntries } from './processors/lang';
import { encodeRgbaToPngSync } from './processors/image';
import { getFallbackMappings, getTargetContext, loadLegacyJavaMappings, loadMappings } from './rules';
import type { ConversionDirection } from './types';

const png = encodeRgbaToPngSync(16, 32, new Uint8Array(16 * 32 * 4).fill(255));
const meta = strToU8(JSON.stringify({ pack: { pack_format: 104, description: 'Synthetic' } }));

async function convert(direction: ConversionDirection, files: Record<string, Uint8Array>) {
  const { buffer, report } = await convertBuffer(zipSync(files).slice().buffer, 'test.zip', {
    direction, javaVersionId: '26.4.0', bedrockVersionId: '1.26.50',
    enableGuiConversion: false, enableAudioReencode: false,
  });
  const output = unzipSync(buffer);
  const paths = Object.keys(output).filter(p => !p.endsWith('/'));
  return { output, paths, report };
}

it('restores the Java namespace even when the fallback is the active mapping', async () => {
  await loadMappings();
  const misplaced = Object.keys(getFallbackMappings().bedrock_to_java)
    .filter(p => p.startsWith('textures/') && !getTargetContext(p, 'bedrock-to-java')?.startsWith('assets/minecraft/'));
  expect(misplaced.length).toBe(0);
  expect(getTargetContext('textures/blocks/STONE.TGA', 'bedrock-to-java')).toBe('assets/minecraft/textures/block/stone.png');
});

it('uses the spear item and held slots and the four ordered dried ghast states in both editions', async () => {
  const java: Record<string, Uint8Array> = { 'pack.mcmeta': meta };
  const bedrock: Record<string, Uint8Array> = {};
  const tiles: Record<string, { textures: string[] }> = {};
  const items: Record<string, { textures: string }> = {};
  let tag = 0;
  function pair(j: string, b: string, size: number) {
    const data = new Uint8Array(size * size * 4).fill(255);
    data[0] = ++tag;
    data[7] = 0;
    java['assets/minecraft/textures/' + j + '.png'] = bedrock['textures/' + b + '.png'] =
      encodeRgbaToPngSync(size, size, data);
  }
  for (const name of ['wooden', 'stone', 'copper', 'iron', 'golden', 'diamond', 'netherite']) {
    const key = name.replace(/en$/, '') + '_spear';
    pair('item/' + name + '_spear', 'items/spear/' + key, 16);
    pair('item/' + name + '_spear_in_hand', 'entity/spear/' + key, 32);
    items[key] = { textures: 'textures/items/spear/' + key };
  }
  for (const [face, side] of Object.entries({ north: 'front', south: 'back', east: 'right', west: 'left',
    top: 'top', bottom: 'bottom', tentacles: 'tentacles' })) {
    const textures = [];
    for (let i = 0; i < 4; i++) {
      const path = 'blocks/dried_ghast_state_' + (i + 1) + '_' + side;
      textures.push('textures/' + path);
      pair('block/dried_ghast_hydration_' + i + '_' + face, path, face === 'tentacles' ? 32 : 16);
    }
    tiles['dried_ghast_' + side] = { textures };
  }
  const ghast = 'assets/minecraft/textures/block/dried_ghast_hydration_2_north.png';
  const { output } = await convert('java-to-bedrock', {
    ...java, [ghast + '.mcmeta']: strToU8('{"animation":{"frametime":3}}'),
  });
  for (const [path, bytes] of Object.entries(bedrock)) expect(output[path], path).toEqual(bytes);
  expect(JSON.parse(strFromU8(output['textures/item_texture.json'])).texture_data).toEqual(items);
  expect(JSON.parse(strFromU8(output['textures/terrain_texture.json'])).texture_data).toEqual(tiles);
  expect(JSON.parse(strFromU8(output['textures/flipbook_textures.json']))).toMatchObject([
    { atlas_tile: 'dried_ghast_front', atlas_index: 2 },
  ]);
  const reverse = await convert('bedrock-to-java', { ...bedrock, 'manifest.json': output['manifest.json'] });
  for (const [path, bytes] of Object.entries(java)) {
    if (path.endsWith('.png')) expect(reverse.output[path], path).toEqual(bytes);
  }
});

it.each([true, false])('checks spear and dried ghast colors before writing material maps, Java source=%s', async forward => {
  const input = forward ? ['item/wooden_spear', 'item/wooden_spear_in_hand', 'block/dried_ghast_hydration_0_north']
    : ['items/spear/wood_spear', 'entity/spear/wood_spear', 'blocks/dried_ghast_state_1_front'];
  const run = async (mode: 'missing' | 'alias' | 'invalid' | 'uniform' | 'density', version = '26.4.0') => {
    const files: Record<string, Uint8Array> = {};
    for (const stem of input) {
      const base = (forward ? 'assets/minecraft/textures/' : 'textures/') + stem;
      if (mode === 'invalid') files[base + '.png'] = new Uint8Array([1, 2, 3]);
      if (mode === 'density') files[base + '.png'] = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4));
      files[base + (forward ? '_n.png' : '_normal.png')] = png;
      if (forward) continue;
      const name = stem.split('/').at(-1)!;
      if (mode === 'alias') files[base.replace(/\/[^/]+$/, '/diffuse.png')] = png;
      const color = mode === 'alias' ? 'diffuse' : mode === 'uniform' ? [1, 1, 1, 1] : name;
      files[base + '.texture_set.json'] = strToU8(JSON.stringify({
        'minecraft:texture_set': { color, normal: name + '_normal' },
      }));
    }
    const { buffer, report } = await convertBuffer(zipSync(files).slice().buffer, 'test.zip', {
      direction: forward ? 'java-to-bedrock' : 'bedrock-to-java',
      javaVersionId: version, sourceJavaVersionId: version, bedrockVersionId: '1.26.70', sourceBedrockVersionId: '1.26.70',
      enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true,
    });
    expect(report.errorCount).toBe(0);
    return Object.keys(unzipSync(buffer)).filter(p => /(?:spear|dried_ghast).*\.(?:png|json)$/.test(p));
  };
  for (const mode of ['missing', 'invalid', 'uniform'] as const) expect(await run(mode)).toEqual([]);
  expect(await run('density')).toHaveLength(3);
  if (!forward) {
    expect(await run('alias', '1.21.5')).toEqual([]);
    expect(await run('alias', '1.21.6')).toHaveLength(2);
    expect(await run('alias', '1.21.9')).toHaveLength(2);
    expect(await run('alias', '1.21.11')).toHaveLength(6);
  }
});

it('does not emit modern item and block images when their renderer is missing', async () => {
  for (const [java, bedrock] of [['1.21.5', '1.26.70'], ['1.21.11', '1.21.50']]) {
    const { buffer, report } = await convertBuffer(zipSync({
      'pack.mcmeta': meta,
      'assets/minecraft/textures/item/wooden_spear.png': png,
      'assets/minecraft/textures/block/dried_ghast_hydration_0_north.png': png,
    }).slice().buffer, 'test.zip', {
      direction: 'java-to-bedrock', sourceJavaVersionId: java, javaVersionId: java, bedrockVersionId: bedrock,
      enableGuiConversion: false, enableAudioReencode: false,
    });
    expect(Object.keys(unzipSync(buffer)).filter(p => /spear|dried_ghast/.test(p))).toEqual([]);
    expect(report.details.filter(d => d.warning && d.status === 'skipped')).toHaveLength(2);
  }
});

it('counts one flipbook file while retaining a detail for each contributing animation', async () => {
  const animation = strToU8(JSON.stringify({ animation: { frametime: 2 } }));
  const { output, paths, report } = await convert('java-to-bedrock', {
    'pack.mcmeta': meta,
    'assets/minecraft/textures/block/stone.png': png,
    'assets/minecraft/textures/block/stone.png.mcmeta': animation,
    'assets/minecraft/textures/block/dirt.png': png,
    'assets/minecraft/textures/block/dirt.png.mcmeta': animation,
  });
  const atlas = 'textures/flipbook_textures.json';
  expect(JSON.parse(strFromU8(output[atlas]))).toHaveLength(2);
  expect(report.details.filter(d => d.outputPath === atlas)).toHaveLength(2);
  expect(report.convertedCount).toBe(paths.length);
});

it('counts a merged locale once and preserves the primary JSON value', async () => {
  const { output, paths, report } = await convert('java-to-bedrock', {
    'pack.mcmeta': meta,
    'assets/minecraft/lang/en_us.lang': strToU8('item.apple.name=old\n'),
    'assets/minecraft/lang/en_us.json': strToU8('{"item.minecraft.apple":"new"}'),
  });
  expect(strFromU8(output['texts/en_US.lang'])).toBe('item.apple.name=new\n');
  expect(report.convertedCount).toBe(paths.length);
});

it.each([
  ['java-to-bedrock', 'assets/minecraft/textures/entity/projectiles/spectral_arrow.png'],
  ['bedrock-to-java', 'textures/items/potion_bottle_heal.png'],
] as const)('classifies a known unsupported input in %s', async (direction, path) => {
  const { report, paths } = await convert(direction, { [path]: png });
  expect(paths).toHaveLength(0);
  expect(report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(report.convertibleCandidateCount).toBe(1);
  expect(report.details.some(d => d.filename === path && d.warning)).toBe(true);
});

it('does not promote a data skip, icon or metadata into an example when there are no candidates', async () => {
  const { report, paths } = await convert('java-to-bedrock', {
    'pack.mcmeta': meta, 'pack.png': png, 'data/demo/note.txt': strToU8('note'),
  });
  expect(paths).toHaveLength(0);
  expect(report.totalFiles).toBe(3);
  expect(report.convertibleCandidateCount).toBe(0);
  expect(report.zeroConversionObservation).toBeUndefined();
  expect(report.zeroConversionReason).toBe('NO_CONVERTIBLE_ASSETS');
});

it('counts the inactive subpack as input only and explains the selected UI texture', async () => {
  const { report, paths } = await convert('bedrock-to-java', {
    'manifest.json': strToU8(JSON.stringify({
      format_version: 2, header: { name: 'Demo', min_engine_version: [1, 26, 50] },
      modules: [{ type: 'resources' }], subpacks: [{ name: 'Active', folder_name: 'hi', memory_tier: 1 }],
    })),
    'subpacks/hi/': new Uint8Array(),
    'subpacks/hi/textures/ui/demo.png': png,
    'subpacks/other/textures/blocks/stone.png': png,
  });
  expect(paths).toHaveLength(0);
  expect(report.totalFiles).toBe(3);
  expect(report.convertibleCandidateCount).toBe(1);
  expect(report.zeroConversionObservation).toEqual({ code: 'ui_unmapped', coversAll: true });
});

it.each([0, 1, 2])('ignores %i unrelated data files when explaining an unmapped GUI candidate', async n => {
  const files: Record<string, Uint8Array> = {
    'pack.mcmeta': meta,
    'assets/minecraft/textures/gui/sprites/demo/icon.png': png,
  };
  for (let i = 0; i < n; i++) files['data/demo/' + i + '.txt'] = strToU8('note');
  const { report, paths } = await convert('java-to-bedrock', files);
  const t = getTranslation('ja');
  expect(paths).toHaveLength(0);
  expect(report.totalFiles).toBe(n + 2);
  expect(report.convertibleCandidateCount).toBe(1);
  expect(report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  const observation = report.zeroConversionObservation;
  expect(zeroConversionMessage(t, report)).toBe(t.errorZeroTarget);
  expect(observation?.code).toBe('gui_unmapped');
});

it('distinguishes one classified block from unrelated data without counting generated output', async () => {
  const files = {
    'pack.mcmeta': meta,
    'assets/demo/textures/block/test.png': png,
    'data/demo/test.txt': strToU8('note'),
  };
  const { report } = await convert('java-to-bedrock', files);
  const t = getTranslation('en');
  expect(report.convertibleCandidateCount).toBe(1);
  const observation = report.zeroConversionObservation;
  expect(zeroConversionMessage(t, report)).toBe(t.errorZeroUnmapped);
  expect(observation?.role).toBe('block');
  const ok = await convert('java-to-bedrock', { ...files, 'assets/minecraft/textures/block/stone.png': png });
  expect(ok.paths).toContain('manifest.json');
  expect(ok.report.convertibleCandidateCount).toBeUndefined();
  expect(ok.report.zeroConversionObservation).toBeUndefined();
});

it('uses the same 600 candidates in both ZIP orders, distinguishing a GUI example from all blocks', async () => {
  for (const gui of [false, true]) {
    const files: Record<string, Uint8Array> = { 'pack.mcmeta': meta };
    for (let i = 0; i < 600; i++) {
      const base = gui && i ? 'minecraft/textures/gui/sprites/demo/' : 'demo/textures/block/';
      files['assets/' + base + i + '.png'] = png;
    }
    for (const input of [files, Object.fromEntries(Object.entries(files).reverse())]) {
      const { report } = await convert('java-to-bedrock', input);
      expect(report.convertibleCandidateCount).toBe(600);
      const observation = report.zeroConversionObservation;
      expect(observation?.coversAll).toBe(!gui);
      expect(observation?.code).toBe(gui ? 'gui_unmapped' : 'unmapped');
      const t = getTranslation('en');
      expect(zeroConversionMessage(t, report)).toBe(gui ? t.errorZeroTarget : t.errorZeroUnmapped);
    }
  }
});

it('adds a resource manifest for Bedrock version updates only when resources were converted', async () => {
  const { report, output, paths } = await convert('bedrock-to-bedrock', { 'textures/blocks/dirt.png': png });
  expect(output['manifest.json']).toBeDefined();
  const manifest = JSON.parse(strFromU8(output['manifest.json']));
  expect(manifest.header.min_engine_version).toEqual([1, 26, 50]);
  expect(manifest.modules[0].type).toBe('resources');
  expect(manifest.modules[0].uuid).not.toBe(manifest.header.uuid);
  expect(report.convertedCount).toBe(paths.length);
  await expect(convert('bedrock-to-bedrock', {})).rejects.toThrow('INVALID_PACK');
});

it('round-trips both stair and snow translations in either order', async () => {
  const path = 'assets/minecraft/lang/en_us.json';
  const words = {
    'block.minecraft.cobblestone_stairs': 'COBBLE',
    'block.minecraft.stone_stairs': 'STONE',
    'block.minecraft.snow': 'LAYER',
    'block.minecraft.snow_block': 'CUBE',
  };
  for (const input of [words, Object.fromEntries(Object.entries(words).reverse())]) {
    const forward = await convert('java-to-bedrock', { 'pack.mcmeta': meta, [path]: strToU8(JSON.stringify(input)) });
    const lang = forward.output['texts/en_US.lang'];
    expect(strFromU8(lang).trim().split('\n').sort()).toEqual([
      'tile.normal_stone_stairs.name=STONE',
      'tile.snow.name=CUBE',
      'tile.snow_layer.name=LAYER',
      'tile.stone_stairs.name=COBBLE',
    ]);
    const backward = await convert('bedrock-to-java', { 'texts/en_US.lang': lang });
    expect(JSON.parse(strFromU8(backward.output[path]))).toEqual(words);
  }
});

it('preserves the existing single snow key across the Java 1.12 language boundary', async () => {
  await loadLegacyJavaMappings();
  const old = new Map([['tile.snow.name', 'snow']]);
  const modern = new Map([['block.minecraft.snow', 'snow']]);
  expect(mapJavaLangEntries(old, '1.12-to-1.13')).toEqual(modern);
  expect(mapJavaLangEntries(modern, '1.13-to-1.12')).toEqual(old);
});
