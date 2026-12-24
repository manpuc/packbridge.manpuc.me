import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync } from './processors/image';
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
