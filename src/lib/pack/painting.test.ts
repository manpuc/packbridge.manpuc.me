import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

const folder = 'assets/minecraft/textures/painting/';
const atlas = 'textures/painting/kz.png';
const json = (value: unknown) => strToU8(JSON.stringify(value));
function picture(w: number, h: number, tag: number) {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([tag, i % w, i / w, i % 3 ? 255 : 31], i * 4);
  return encodeRgbaToPngSync(w, h, px);
}

function pictures(scale = 1) {
  const files: Record<string, Uint8Array> = {};
  for (const [w, h, names] of [
    [1, 1, 'kebab aztec alban aztec2 bomb plant wasteland back'],
    [2, 1, 'pool courbet sea sunset creebet'],
    [1, 2, 'wanderer graham'],
    [2, 2, 'match bust stage void skull_and_roses wither earth wind fire water'],
    [4, 2, 'fighters'],
    [4, 3, 'skeleton donkey_kong'],
    [4, 4, 'pointer pigscene burning_skull'],
  ] as const) {
    for (const name of names.split(' ')) {
      files[folder + name + '.png'] = picture(16 * w * scale, 16 * h * scale, Object.keys(files).length + 1);
    }
  }
  return files;
}

async function convert(forward: boolean, input: Record<string, Uint8Array>, old = false, pbr = true) {
  const pack = forward
    ? { ...input, 'pack.mcmeta': json({ pack: { pack_format: old ? 97 : 104, description: 'Art' } }) }
    : { ...input, 'manifest.json': json({ format_version: 2, header: { min_engine_version: [1, 26, 70] } }) };
  const { buffer, report } = await convertBuffer(zipSync(pack).slice().buffer, 'art.zip', {
    direction: forward ? 'java-to-bedrock' : 'bedrock-to-java',
    javaVersionId: old ? '26.3.0' : '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: pbr,
  });
  return { out: unzipSync(buffer), report };
}

it('packs 30 legacy paintings and the tiled back without changing standalone paintings', async () => {
  const k = 3;
  const set = pictures(k);
  const single = picture(16, 16, 67);
  const { out, report } = await convert(true, { ...set, [folder + 'meditative.png']: single });
  expect(out[atlas]).toBeDefined();
  const sheet = decodePngToRgbaSync(out[atlas])!;
  expect([sheet.width, sheet.height]).toEqual([256 * k, 256 * k]);
  for (const [x, y, name] of [[0, 0, 'kebab'], [192, 112, 'donkey_kong'], [128, 192, 'burning_skull'], [240, 48, 'back']] as const) {
    const offset = ((y * k + 1) * sheet.width + x * k + 2) * 4;
    const src = decodePngToRgbaSync(set[folder + name + '.png'])!;
    const start = (src.width + 2) * 4;
    expect(sheet.rgba.slice(offset, offset + 4)).toEqual(src.rgba.slice(start, start + 4));
  }
  expect(out['textures/painting/meditative.png']).toEqual(single);
  expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([atlas, 'textures/painting/meditative.png']);
  expect(report.details.filter(d => d.status === 'converted' && d.outputPath === atlas)).toHaveLength(31);
  expect(report.convertedCount).toBe(Object.keys(out).filter(path => !path.endsWith('/')).length);
});

it('reads an independent atlas, prefers PNG and warns when the back cannot fit a single tile', async () => {
  const png = picture(256, 256, 52);
  const tga = encodeRgbaToTgaSync(256, 256, new Uint8Array(256 * 256 * 4).fill(98));
  const files = { [atlas]: png, 'textures/painting/kz.tga': tga };
  for (const input of [files, Object.fromEntries(Object.entries(files).reverse())]) {
    const { out, report } = await convert(false, input);
    expect(out[folder + 'kz.png']).toBeUndefined();
    const skull = decodePngToRgbaSync(out[folder + 'burning_skull.png'])!;
    expect([skull.width, skull.height, ...skull.rgba.slice(0, 3)]).toEqual([64, 64, 52, 128, 192]);
    expect(out[folder + 'back.png']).toBeUndefined();
    expect(report.details.some(d => d.warning && d.reason?.includes('back'))).toBe(true);
    expect(report.details.filter(d => d.status === 'converted' && d.filename === atlas)).toHaveLength(30);
    expect(report.skippedCount).toBe(1);
  }
  const { out } = await convert(false, { 'textures/painting/kz.tga': tga });
  expect(decodePngToRgbaSync(out[folder + 'back.png'])?.rgba[3]).toBe(98);
});

it('rejects incomplete, mismatched and over-budget layouts, without losing independent images', async () => {
  const valid = pictures();
  const single = picture(16, 16, 72);
  for (const input of [
    { [folder + 'kebab.png']: single },
    { ...valid, [folder + 'back.png']: picture(32, 32, 71) },
    { ...valid, [folder + 'kebab.png']: picture(17, 17, 70) },
  ]) {
    const { out, report } = await convert(true, input);
    expect(out[atlas]).toBeUndefined();
    expect(report.convertedCount).toBe(0);
    expect(report.details.some(d => d.warning)).toBe(true);
    const mixed = await convert(true, { ...input, [folder + 'meditative.png']: single });
    expect(mixed.out['textures/painting/meditative.png']).toEqual(single);
  }
  const broken = await convert(true, { ...valid, [folder + 'aztec.png']: valid[folder + 'aztec.png'].slice(0, 33) });
  expect(broken.report.convertedCount).toBe(0);
  expect(broken.report.zeroConversionReason).toBe('FORMAT_OR_DECODE_FAILED');
  const large = await convert(true, { ...valid, [folder + 'back.png']: picture(272, 272, 71) });
  expect(large.report.convertedCount).toBe(0);
  expect(large.report.details.some(d => d.reason?.includes('size limit'))).toBe(true);
  const invalid = await convert(false, { [atlas]: picture(256, 128, 51) });
  expect(invalid.report.convertedCount).toBe(0);
  const old = await convert(false, { [atlas]: picture(256, 256, 60) }, true);
  expect(old.out[folder + 'kz.png']).toBeDefined();
});

it('does not emit orphaned atlas materials in either direction', async () => {
  const color = picture(16, 16, 60);
  const { out, report } = await convert(true, { ...pictures(), [folder + 'plant_n.png']: color });
  expect(out[atlas]).toBeDefined();
  expect(Object.keys(out).some(p => p.includes('plant'))).toBe(false);
  expect(report.details.find(d => d.filename.endsWith('plant_n.png'))?.warning).toBe(true);
  const reverse = await convert(false, {
    [atlas]: picture(256, 256, 42),
    'textures/painting/kz.texture_set.json': json({ 'minecraft:texture_set': { color: 'kz', normal: 'mat' } }),
    'textures/painting/mat.png': color,
    'textures/painting/kz_mer.png': color,
  });
  expect(Object.keys(reverse.out).filter(p => p.includes('/kz') || p.endsWith('/mat.png'))).toEqual([]);
  expect(reverse.report.details.find(d => d.filename.endsWith('mat.png'))?.warning).toBe(true);
});

it('keeps a standalone painting shared with an atlas material and prefers atlas slots over stale individual files', async () => {
  const shared = picture(16, 16, 80);
  const files = {
    [atlas]: picture(256, 256, 33),
    'textures/painting/kebab.png': picture(16, 16, 95),
    'textures/painting/kz.texture_set.json': json({ 'minecraft:texture_set': { color: 'kz', normal: 'meditative' } }),
    'textures/painting/meditative.png': shared,
  };
  for (const pbr of [true, false]) {
    for (const order of [files, Object.fromEntries(Object.entries(files).reverse())]) {
      const { out, report } = await convert(false, order, false, pbr);
      expect(out[folder + 'meditative.png']).toEqual(shared);
      expect(decodePngToRgbaSync(out[folder + 'kebab.png'])?.rgba[0]).toBe(33);
      expect(report.skippedCount).toBe(2);
      expect(report.details.filter(d => d.status === 'converted' && d.outputPath === folder + 'kebab.png')).toHaveLength(1);
    }
  }
});
