import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync } from './processors/image';
import type { ConversionDirection } from './types';

const json = (data: unknown) => strToU8(JSON.stringify(data));
const png = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4).fill(255));
const java = 'assets/minecraft/textures/';
const fonts = {
  java: {
    'assets/minecraft/font/default.json': json({ providers: [
      { type: 'bitmap', file: 'minecraft:letters/custom.png' },
      { type: 'minecraft:bitmap', file: 'minecraft:item/font.png' },
    ] }),
    'assets/extra/font/alt.json': json({ providers: [{ type: 'bitmap', file: 'extra:letters/page.png' }] }),
    'assets/extra/textures/letters/page.png': png,
    [java + 'letters/custom.png']: png,
    [java + 'letters/custom.png.mcmeta']: json({ texture: { blur: true } }),
    [java + 'letters/custom_n.png']: png,
    [java + 'font/ascii.png']: png,
    [java + 'font/glyph_sizes.bin']: new Uint8Array(2),
    'assets/minecraft/optifine/font/ascii.properties': strToU8('width.32=4'),
  },
  bedrock: {
    'font/default8.png': png,
    'texts/ja_JP/font/glyph_05.png': png,
    'textures/font/bitmap.png': png,
    'textures/font/bitmap_normal.png': png,
    'textures/font/bitmap.texture_set.json': json({ 'minecraft:texture_set': { color: 'bitmap', normal: 'bitmap_normal' } }),
  },
};

async function run(direction: ConversionDirection, enableFontConversion?: boolean, onlyFont = false) {
  const fromJava = direction.startsWith('java');
  const input = fromJava
    ? { 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'fixture' } }), ...fonts.java,
      ...(!onlyFont && { [java + 'item/font.png']: png, [java + 'block/glyph_00.png']: png }) }
    : { 'manifest.json': json({ format_version: 2, header: { name: 'fixture', min_engine_version: [1, 26, 70] } }),
      ...fonts.bedrock, ...(!onlyFont && { 'textures/items/font.png': png, 'textures/blocks/glyph_00.png': png }) };
  const result = await convertBuffer(zipSync(input).slice().buffer, fromJava ? 'p.zip' : 'p.mcpack', {
    direction, javaVersionId: '26.4.0', bedrockVersionId: '1.26.70', enableGuiConversion: false,
    enableAudioReencode: false, enablePbrConversion: true, enableModelConversion: true, enableFontConversion,
  });
  return { files: unzipSync(result.buffer), report: result.report };
}

for (const direction of ['java-to-bedrock', 'bedrock-to-java'] as const) {
  const toBedrock = direction === 'java-to-bedrock';
  const output = toBedrock ? 'textures/font/ascii.png' : java + 'font/bitmap.png';
  it(direction + ' skips font data by default, including bitmap references and PBR companions', async () => {
    for (const flag of [undefined, false]) {
      const { files, report } = await run(direction, flag);
      expect(report.errorCount).toBe(0);
      expect(files[toBedrock ? 'textures/items/font.png' : java + 'item/font.png']).toBeDefined();
      expect(files[toBedrock ? 'textures/blocks/glyph_00.png' : java + 'block/glyph_00.png']).toBeDefined();
      expect(Object.keys(files).filter(p => /\/(?:font|letters)\//.test(p))).toEqual([]);
      for (const path of Object.keys(toBedrock ? fonts.java : fonts.bedrock)) {
        expect(report.details.filter(d => d.filename === path)).toEqual([
          expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringContaining('Font conversion is disabled') }),
        ]);
      }
    }
  });

  it(direction + ' only attempts existing font mappings when explicitly enabled', async () => {
    expect((await run(direction, true)).files[output]).toBeDefined();
    const { report } = await run(direction, false, true);
    expect(report.convertedCount).toBe(0);
    expect(report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  });
}

it('preserves font files in same-edition packs regardless of the cross-edition option', async () => {
  for (const direction of ['java-to-java', 'bedrock-to-bedrock'] as const) {
    const font = direction === 'java-to-java' ? 'assets/minecraft/font/default.json' : 'font/default8.png';
    const off = await run(direction);
    const on = await run(direction, true);
    expect(off.files[font]).toBeDefined();
    expect(off.files[font]).toEqual(on.files[font]);
  }
});

it('keeps a custom bitmap and its PBR when a Java model shares the font provider texture', async () => {
  const { buffer } = await convertBuffer(zipSync({
    'pack.mcmeta': json({ pack: { pack_format: 104, description: 'shared' } }),
    'assets/minecraft/font/shared.json': json({ providers: [{ type: 'bitmap', file: 'minecraft:extra/mixed.png' }] }),
    'assets/minecraft/models/block/test.json': json({ textures: { all: 'minecraft:extra/mixed' } }),
    [java + 'extra/mixed.png']: png,
    [java + 'extra/mixed_n.png']: png,
  }).slice().buffer, 'shared.zip', {
    direction: 'java-to-bedrock', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true,
  });
  const files = unzipSync(buffer);
  expect(files['textures/extra/mixed.png']).toEqual(png);
  expect(files['textures/extra/mixed_normal.png']).toBeDefined();
});

it('labels unverified font sheets and unsupported font definitions when enabled', async () => {
  const je = (await run('java-to-bedrock', true)).report;
  const be = (await run('bedrock-to-java', true)).report;
  expect(je.details.find(d => d.filename === java + 'font/ascii.png')).toMatchObject({ status: 'converted', warning: true });
  expect(je.details.find(d => d.filename.endsWith('font/default.json'))).toMatchObject({ status: 'skipped', warning: true });
  expect(be.details.find(d => d.filename === 'texts/ja_JP/font/glyph_05.png')).toMatchObject({ status: 'skipped', warning: true });
});
