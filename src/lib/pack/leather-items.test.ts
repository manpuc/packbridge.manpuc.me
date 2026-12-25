import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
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

const modelPath = 'assets/minecraft/models/item/leather_chestplate.json';
const itemPath = 'assets/minecraft/items/leather_chestplate.json';
const sprite = item + 'leather_chestplate';
const output = 'textures/items/leather_chestplate';
const model = (textures: Record<string, string>) => json({
  parent: 'minecraft:item/generated', textures: { layer0: 'minecraft:item/leather_chestplate', ...textures },
});

it.each([false, true])('uses the generated icon model overlay and leaves shared textures available with models=%s', async enabled => {
  const { files } = await convert({
    [modelPath]: model({ layer1: '#trim', trim: 'minecraft:item/extra/details' }),
    [itemPath]: json({ model: {
      type: 'minecraft:select', property: 'minecraft:trim_material',
      fallback: { type: 'minecraft:model', model: 'minecraft:item/leather_chestplate', tints: [{ type: 'minecraft:dye' }] },
    } }),
    [sprite + '.png']: base, [sprite + '_overlay.png']: base,
    [item + 'extra/details.png']: layer(),
  }, '1.26.70', enabled);
  expect(decodeTgaToRgba(files[output + '.tga'])!.rgba.slice(0, 8))
    .toEqual(new Uint8Array([255, 255, 255, 255, 91, 61, 31, 3]));
  expect(files['textures/items/extra/details.png']).toEqual(layer());
});

it('ignores an unused overlay only for a verified single-layer leather icon', async () => {
  const input = { [sprite + '.png']: base, [sprite + '_overlay.png']: layer(), [modelPath]: model({}) };
  const icon = await convert(input);
  expect(icon.files[output + '.png']).toEqual(base);
  expect(icon.files[output + '.tga']).toBeUndefined();
  expect(icon.report.details.find(d => d.filename === sprite + '_overlay.png')?.status).toBe('skipped');
  const unsupported: Record<string, Uint8Array>[] = [
    { [itemPath]: json({ model: { type: 'minecraft:model', model: 'minecraft:item/elsewhere' } }) },
    { [modelPath]: model({ layer1: 'item/missing' }) },
    { [modelPath]: model({ layer1: '#loop', loop: '#loop' }) },
    { [modelPath]: model({ layer1: 'item/../elsewhere' }) },
    { [modelPath]: strToU8('{') },
    { 'assets/minecraft/models/item/generated.json': json({ parent: 'builtin/generated', textures: { layer1: 'item/leather_chestplate_overlay' } }) },
  ];
  for (const overrides of unsupported) {
    const fallback = await convert({ ...input, ...overrides });
    expect(fallback.files[output + '.tga']).toBeDefined();
  }
});

it('bounds optional icon metadata before overriding the sibling texture', async () => {
  const input = { [sprite + '.png']: base, [sprite + '_overlay.png']: layer() };
  const limit = 2 * 1024 * 1024;
  const bytes = new Uint8Array(limit + 1).fill(32);
  bytes.set(model({}));
  for (const size of [limit - 1, limit, limit + 1]) {
    const { files } = await convert({ ...input, [modelPath]: bytes.subarray(0, size) });
    expect(files[output + (size > limit ? '.tga' : '.png')]).toBeDefined();
  }
});

it.each(['1.26.60', '1.26.70'])('does not turn orphan overlays or malformed images into icons for %s', async version => {
  const invalid = encodeRgbaToTgaSync(16, 16, new Uint8Array(16 * 16 * 4));
  for (const [suffix, bytes] of [
    ['_overlay.PNG', layer()], ['_overlay.tga', invalid], ['.tga', invalid], ['.png', base.slice(0, 33)],
  ] as const) {
    const { files, report } = await convert({ [sprite + suffix]: bytes, [item + 'apple.png']: base }, version);
    expect(files[output + '.png']).toBeUndefined();
    expect(files[output + '.tga']).toBeUndefined();
    expect(report.details.find(d => d.filename === sprite + suffix)).toMatchObject({ status: 'skipped', warning: true });
  }
  const pair = await convert({ [sprite + '.PNG']: layer(), [sprite + '.png']: base, [sprite + '.tga']: layer() }, version);
  expect(pair.files[output + '.png']).toEqual(base);
});
