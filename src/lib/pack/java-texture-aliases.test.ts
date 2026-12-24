import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync } from './processors/image';
import type { ConversionDirection } from './types';
import { JAVA_VERSIONS } from './versions';

const root = 'assets/minecraft/textures/';
const old = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4).fill(31));
const modern = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4).fill(73));

async function convert(direction: ConversionDirection, source: string, target: string,
  input: Record<string, Uint8Array>, model = true) {
  const meta: Record<string, Uint8Array> = {};
  if (direction.startsWith('java')) {
    const version = JAVA_VERSIONS.find(v => v.id === source)!;
    meta['pack.mcmeta'] = strToU8(JSON.stringify({ pack: { pack_format: version.packFormat, description: 'Test' } }));
  }
  const { buffer } = await convertBuffer(zipSync({ ...meta, ...input }).slice().buffer, 'aliases.zip', {
    direction, javaVersionId: target, sourceJavaVersionId: source, bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: model, enablePbrConversion: true,
  });
  return unzipSync(buffer);
}

it.each([
  ['1.21.0', '1.21.2', 'entity/elytra', 'entity/equipment/wings/elytra'],
  ['1.21.0', '1.21.2', 'models/armor/chainmail_layer_1', 'entity/equipment/humanoid/chainmail'],
  ['1.21.0', '1.21.2', 'models/armor/iron_layer_2', 'entity/equipment/humanoid_leggings/iron'],
  ['1.21.2', '1.21.4', 'item/broken_elytra', 'item/elytra_broken'],
  ['1.21.11', '26.1.0', 'entity/shield_base_nopattern', 'entity/shield/shield_base_nopattern'],
  ['1.21.11', '26.1.0', 'entity/shield_base', 'entity/shield/shield_base'],
  ['1.21.11', '26.1.0', 'entity/cat/tabby', 'entity/cat/cat_tabby'],
  ['26.1.0', '26.2.0', 'block/purpur_pillar', 'block/purpur_pillar_side'],
  ['26.1.0', '26.2.0', 'block/quartz_pillar', 'block/quartz_pillar_side'],
])('moves %s to %s in both directions and keeps source-version priority for %s', async (low, high, from, to) => {
  const before = root + from;
  const after = root + to;
  const suffixes = ['.png', '_n.png', '_s.png', '.png.mcmeta'];
  for (const upgrade of [true, false]) {
    const [src, dst, primary, secondary] = upgrade
      ? [low, high, before, after]
      : [high, low, after, before];
    for (const mixed of [true, false]) {
      const input: Record<string, Uint8Array> = {};
      for (const suffix of suffixes) {
        input[primary + suffix] = suffix.endsWith('mcmeta') ? strToU8('{"texture":{"blur":false}}') : old;
        if (mixed) input[secondary + suffix] = suffix.endsWith('mcmeta') ? strToU8('{"texture":{"blur":true}}') : modern;
      }
      const output = await convert('java-to-java', src, dst, input);
      for (const suffix of suffixes) {
        expect(output[secondary + suffix]).toEqual(input[primary + suffix]);
        expect(output[primary + suffix]).toBeUndefined();
      }
    }
  }
});

it('uses modern names for Bedrock inputs and the existing Bedrock targets for modern Java input', async () => {
  const pairs = [
    ['entity/cat/cat_tabby', 'entity/cat/tabby'],
    ['entity/cat/cat_british_shorthair', 'entity/cat/britishshorthair'],
    ['block/quartz_pillar_side', 'blocks/quartz_block_lines'],
    ['block/purpur_pillar_side', 'blocks/purpur_pillar'],
    ['item/elytra_broken', 'items/broken_elytra'],
  ].map(([java, bedrock]) => [root + java + '.png', 'textures/' + bedrock + '.png']);
  const je = Object.fromEntries(pairs.map(([java]) => [java, modern]));
  const be = Object.fromEntries(pairs.map(([, bedrock]) => [bedrock, modern]));
  const forward = await convert('java-to-bedrock', '26.4.0', '26.4.0', je);
  const backward = await convert('bedrock-to-java', '26.4.0', '26.4.0', be);
  for (const [java, bedrock] of pairs) {
    expect(forward[bedrock], bedrock).toEqual(modern);
    expect(backward[java], java).toEqual(modern);
  }
  const off = await convert('bedrock-to-java', '26.4.0', '26.4.0', be, false);
  expect(off[pairs[0][0]]).toBeUndefined();
  expect(off[pairs[2][0]]).toEqual(modern);
});

it('leaves collars, baby names and custom entity paths alone', async () => {
  const files = Object.fromEntries(['cat_collar', 'ocelot', 'cat_tabby_baby', 'custom']
    .map(k => [root + 'entity/cat/' + k + '.png', old]));
  const output = await convert('java-to-java', '1.21.11', '26.4.0', files);
  for (const key of Object.keys(files)) expect(output[key]).toEqual(old);
});

it('does not let the alternate Java cat filename supply PBR for the winning color', async () => {
  const a = root + 'entity/cat/tabby';
  const b = root + 'entity/cat/cat_tabby';
  for (const [version, primary, secondary] of [['1.21.11', a, b], ['26.4.0', b, a]]) {
    const data = { [primary + '.png']: modern, [secondary + '.png']: old, [secondary + '_s.png']: old };
    for (const input of [data, Object.fromEntries(Object.entries(data).reverse())]) {
      const output = await convert('java-to-bedrock', version, version, input);
      expect(output['textures/entity/cat/tabby.png']).toEqual(modern);
      expect(output['textures/entity/cat/tabby_mer.png']).toBeUndefined();
    }
  }
});

it('uses legacy pillar and broken elytra names when downgrading past flattening', async () => {
  const output = await convert('java-to-java', '26.4.0', '1.12.2', {
    [root + 'block/quartz_pillar_side.png']: modern,
    [root + 'item/elytra_broken.png']: old,
  });
  expect(output[root + 'blocks/quartz_block_lines.png']).toEqual(modern);
  expect(output[root + 'items/broken_elytra.png']).toEqual(old);
});
