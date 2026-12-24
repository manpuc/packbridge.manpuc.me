import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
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

it('adds a resource manifest for Bedrock version updates only when resources were converted', async () => {
  const { report, output, paths } = await convert('bedrock-to-bedrock', { 'textures/blocks/dirt.png': png });
  expect(output['manifest.json']).toBeDefined();
  const manifest = JSON.parse(strFromU8(output['manifest.json']));
  expect(manifest.header.min_engine_version).toEqual([1, 26, 50]);
  expect(manifest.modules[0].type).toBe('resources');
  expect(manifest.modules[0].uuid).not.toBe(manifest.header.uuid);
  expect(report.convertedCount).toBe(paths.length);
  expect((await convert('bedrock-to-bedrock', {})).paths).toHaveLength(0);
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
