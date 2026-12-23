import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionDirection } from './types';

const pixels = new Uint8Array(16 * 16 * 4).fill(255);
const png = encodeRgbaToPngSync(16, 16, pixels);
const tga = encodeRgbaToTgaSync(16, 16, pixels);
const json = (value: unknown) => strToU8(JSON.stringify(value));
const javaMeta = { 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Synthetic' } }) };
const bedrockMeta = { 'manifest.json': json({ header: { name: 'Synthetic', min_engine_version: [1, 26, 70] } }) };
const javaModel = {
  'assets/minecraft/textures/entity/zombie/zombie.png': png,
  'assets/minecraft/textures/entity/zombie/zombie_n.png': png,
  'assets/minecraft/textures/entity/equipment/humanoid/leather.png': png,
  'assets/minecraft/optifine/cem/zombie.jem': json({ texture: 'minecraft:textures/model_art/main.png', models: [] }),
  'assets/minecraft/textures/model_art/main.png': png,
};
const bedrockModel = {
  'textures/entity/saddle_v2.png': png,
  'textures/entity/saddle_v2.tga': tga,
  'textures/entity/saddle_v2_mers.tga': tga,
  'textures/entity/saddle_v2.texture_set.json': json({
    'minecraft:texture_set': { color: 'saddle_v2', metalness_emissive_roughness_subsurface: 'saddle_v2_mers' },
  }),
  'textures/entity/zombie/zombie.tga': tga,
  'textures/entity/zombie/zombie_mers.tga': tga,
  'textures/entity/zombie/zombie.texture_set.json': json({
    'minecraft:texture_set': { color: 'zombie', metalness_emissive_roughness_subsurface: 'zombie_mers' },
  }),
  'textures/models/armor/leather_1.tga': tga,
  'models/entity/custom.geo.json': json({}),
  'entity/custom.entity.json': json({
    'minecraft:client_entity': { description: { identifier: 'demo:custom', textures: { default: 'textures/model_art/main' } } },
  }),
  'textures/model_art/main.tga': tga,
  'textures/model_art/main_normal.tga': tga,
  'textures/model_art/main.texture_set.json': json({ 'minecraft:texture_set': { color: 'main', normal: 'detail_map' } }),
  'textures/model_art/detail_map.tga': tga,
};

async function run(direction: ConversionDirection, files: Record<string, Uint8Array>, enableModelConversion?: boolean) {
  const input = zipSync(files);
  const result = await convertBuffer(input.slice().buffer, 'synthetic.zip', {
    direction, javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableModelConversion, enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true,
  });
  return { ...result, files: unzipSync(result.buffer) };
}

describe('3D Model conversion gate', () => {
  it.each([undefined, false])('skips model-only resources in both directions when set to %s', async (flag) => {
    for (const [direction, meta, model] of [
      ['java-to-bedrock', javaMeta, javaModel],
      ['bedrock-to-java', bedrockMeta, bedrockModel],
    ] as const) {
      const out = await run(direction, { ...meta, ...model }, flag);
      expect(out.report.convertedCount).toBe(0);
      expect(out.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
      expect(out.report.skippedCount).toBe(Object.keys(model).length + 1);
      expect(Object.keys(out.files)).toEqual([]);
      for (const filename of Object.keys(model)) {
        expect(out.report.details).toContainEqual({ filename, status: 'skipped', reason: '3D Model conversion is disabled (Beta)' });
      }
    }
  });

  it('leaves regular textures and conduit alone when disabled', async () => {
    const j2b = await run('java-to-bedrock', {
      ...javaMeta, ...javaModel,
      'assets/minecraft/textures/block/stone.png': png,
      'assets/minecraft/textures/item/leather_chestplate.png': png,
      'assets/minecraft/textures/entity/conduit/base.png': png,
    }, false);
    expect(j2b.files['textures/blocks/stone.png']).toEqual(png);
    expect(j2b.files['textures/items/leather_chestplate.png'] ?? j2b.files['textures/items/leather_chestplate.tga']).toBeDefined();
    expect(j2b.report.details.find(d => d.filename.endsWith('/conduit/base.png'))).toMatchObject({ status: 'converted' });
    const b2j = await run('bedrock-to-java', {
      ...bedrockMeta, ...bedrockModel,
      'textures/blocks/stone.png': png,
      'textures/items/leather_chestplate.png': png,
    }, false);
    expect(b2j.files['assets/minecraft/textures/block/stone.png']).toEqual(png);
    expect(b2j.files['assets/minecraft/textures/item/leather_chestplate.png']).toBeDefined();
  });

  it('permits explicit ON and leaves same-edition textures alone', async () => {
    const java = 'assets/minecraft/textures/entity/zombie/zombie.png';
    const bedrock = 'textures/entity/zombie/zombie.png';
    expect((await run('java-to-java', { ...javaMeta, [java]: png })).files[java]).toEqual(png);
    expect((await run('bedrock-to-bedrock', { ...bedrockMeta, [bedrock]: png })).files[bedrock]).toEqual(png);
    // Use vanilla atlas dimensions so future UV adjustments can operate on these inputs.
    const a = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4));
    const b = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4));
    expect((await run('java-to-bedrock', { ...javaMeta, [java]: a }, true)).files[bedrock]).toBeDefined();
    expect((await run('bedrock-to-java', { ...bedrockMeta, [bedrock]: b }, true)).files[java]).toBeDefined();
  });
});
