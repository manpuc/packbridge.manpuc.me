import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodeTgaToRgba, encodeRgbaToPngSync } from './processors/image';
import { generateItemTexture } from './processors/items';

const slots = ['helmet', 'chestplate', 'leggings', 'boots'];
const item = 'assets/minecraft/textures/item/';
const json = (data: unknown) => strToU8(JSON.stringify(data));
const base = encodeRgbaToPngSync(32, 32, new Uint8Array(32 * 32 * 4).fill(255));

async function convert(input: Record<string, Uint8Array>, bedrockVersionId = '1.26.70', model = false) {
  const pack = zipSync({ 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Items' } }), ...input });
  const { buffer, report } = await convertBuffer(pack.slice().buffer, 'items.zip', {
    direction: 'java-to-bedrock', javaVersionId: '26.4.0', bedrockVersionId,
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: model, enablePbrConversion: false,
  });
  return { files: unzipSync(buffer), report };
}

it('preserves indexed armor slots when a Java sprite has the same basename', async () => {
  const input: Record<string, Uint8Array> = { [item + 'iron_chestplate.png']: base };
  for (const slot of slots) {
    input[item + 'leather_' + slot + '.png'] = base;
    input[item + 'extra/' + slot + '.png'] = base;
  }
  const { files } = await convert(input);
  const atlas = JSON.parse(strFromU8(files['textures/item_texture.json'])).texture_data;
  for (const slot of slots) {
    expect(atlas[slot]).toBeUndefined();
    expect(files['textures/items/extra/' + slot + '.png']).toEqual(base);
    expect(files['textures/items/leather_' + slot + '.png']).toEqual(base);
  }
  expect(atlas.iron_chestplate.textures).toBe('textures/items/iron_chestplate');
  const extra = generateItemTexture(new Set(), { boots: 'extra/boots', boots_alt: 'extra/other' });
  expect(JSON.parse(extra).texture_data).toEqual({ boots_alt: { textures: 'extra/other' } });
});

function layer(alpha = 255) {
  const pixels = new Uint8Array(32 * 32 * 4);
  pixels.set([91, 61, 31, alpha], 4);
  return encodeRgbaToPngSync(32, 32, pixels);
}

it.each([false, true])('merges only the four leather icons for Bedrock 1.26.60 with models=%s', async model => {
  const input: Record<string, Uint8Array> = {};
  for (const slot of [...slots, 'horse_armor']) {
    input[item + 'leather_' + slot + '.png'] = base;
    input[item + 'leather_' + slot + '_overlay.png'] = layer();
  }
  const { files, report } = await convert(input, '1.26.60', model);
  for (const slot of slots) {
    const path = 'textures/items/leather_' + slot;
    expect(files[path + '.tga']).toBeDefined();
    expect(decodeTgaToRgba(files[path + '.tga'])!.rgba.slice(0, 8))
      .toEqual(new Uint8Array([255, 255, 255, 255, 91, 61, 31, 3]));
    expect(files[path + '_overlay.png']).toBeUndefined();
  }
  expect(files['textures/items/leather_horse_armor_overlay.png']).toEqual(layer());
  expect(report.skippedCount).toBe(0);
  expect(report.convertedCount).toBe(Object.keys(files).filter(p => !p.endsWith('/')).length);
});

it('keeps fixed colors when the only translucent base texel is fully covered', async () => {
  const path = item + 'leather_chestplate';
  const target = 'textures/items/leather_chestplate';
  const input = { [path + '.png']: layer(127), [path + '_overlay.png']: layer() };
  const { files, report } = await convert(input);
  expect(files[target + '.tga']).toBeDefined();
  expect(decodeTgaToRgba(files[target + '.tga'])!.rgba.slice(4, 8)).toEqual(new Uint8Array([91, 61, 31, 3]));
  expect(report.details.find(d => d.filename === path + '.png')?.warning).toBeFalsy();
  const partial = await convert({ ...input, [path + '_overlay.png']: layer(254) });
  expect(partial.files[target + '.tga']).toBeUndefined();
  expect(partial.files[target + '.png']).toBeDefined();
  expect(partial.report.details.find(d => d.filename === path + '.png')?.warning).toBe(true);
});
