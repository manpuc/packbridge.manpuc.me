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
  'assets/minecraft/textures/entity/elytra.png': png,
  'assets/minecraft/textures/entity/equipment/wings/elytra.png': png,
  'assets/minecraft/textures/entity/equipment/nautilus_body/iron.png': png,
  'assets/minecraft/textures/entity/equipment/nautilus_body/iron_s.png': png,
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
  it('keeps the elytra icon separate from the worn wings across both model settings', async () => {
    const wings = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(55));
    const java = 'assets/minecraft/textures/';
    const worn = java + 'entity/equipment/wings/elytra.png';
    const bedrock = 'textures/models/armor/elytra.png';
    for (const enabled of [false, true]) {
      const forward = await run('java-to-bedrock', { ...javaMeta, [java + 'item/elytra.png']: png, [worn]: wings }, enabled);
      expect(forward.files['textures/items/elytra.png']).toEqual(png);
      expect(forward.files[bedrock]).toEqual(enabled ? wings : undefined);
      expect(forward.files['textures/entity/equipment/wings/elytra.png']).toBeUndefined();
      const backward = await run('bedrock-to-java', { ...bedrockMeta, 'textures/items/elytra.png': png, [bedrock]: wings }, enabled);
      expect(backward.files[java + 'item/elytra.png']).toEqual(png);
      expect(backward.files[worn]).toEqual(enabled ? wings : undefined);
    }
  });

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

  it.each(['saddle-first', 'sign-first'] as const)(
    'keeps oak sign and its shared normal map when saddle/saddle_v2 are gated off (%s)',
    async (order) => {
      const saddleEntries: Array<[string, Uint8Array]> = [
        ['textures/entity/saddle.texture_set.json', json({
          'minecraft:texture_set': { color: 'saddle', normal: 'shared_normal' },
        })],
        ['textures/entity/saddle_v2.texture_set.json', json({
          'minecraft:texture_set': { color: 'saddle_v2', normal: 'saddle_normal' },
        })],
        ['textures/entity/saddle.png', png],
        ['textures/entity/saddle_v2.png', png],
      ];
      const signEntries: Array<[string, Uint8Array]> = [
        ['textures/entity/sign.png', png],
        ['textures/entity/sign.texture_set.json', json({
          'minecraft:texture_set': { color: 'sign', normal: 'shared_normal' },
        })],
        ['textures/entity/sign_spruce.png', png],
        ['textures/entity/sign_spruce.texture_set.json', json({
          'minecraft:texture_set': { color: 'sign_spruce', normal: 'saddle_normal' },
        })],
        ['textures/entity/shared_normal.tga', tga],
        ['textures/entity/saddle_normal.tga', tga],
      ];
      const ordered = order === 'saddle-first'
        ? [...saddleEntries, ...signEntries]
        : [...signEntries, ...saddleEntries];
      const out = await run('bedrock-to-java', { ...bedrockMeta, ...Object.fromEntries(ordered) }, false);
      expect(out.files['assets/minecraft/textures/entity/signs/oak.png']).toBeDefined();
      expect(out.files['assets/minecraft/textures/entity/signs/oak_n.png']).toBeDefined();
      expect(out.files['assets/minecraft/textures/entity/signs/spruce.png']).toBeDefined();
      expect(out.files['assets/minecraft/textures/entity/signs/spruce_n.png']).toBeDefined();
      expect(out.files['assets/minecraft/textures/entity/equipment/camel_husk_saddle/saddle.png']).toBeUndefined();
      expect(out.files['assets/minecraft/textures/entity/saddle_v2.png']).toBeUndefined();
      expect(out.report.details.filter(d => d.filename === 'textures/entity/shared_normal.tga' && d.status === 'skipped')).toEqual([]);
      expect(out.report.details.filter(d => d.filename === 'textures/entity/saddle_normal.tga' && d.status === 'skipped')).toEqual([]);
    }
  );

  it.each([
    { bedrockVersionId: '1.26.60', minEngine: [1, 26, 60], javaVersionId: '26.3.0', packFormat: 103 },
    { bedrockVersionId: '1.26.70', minEngine: [1, 26, 70], javaVersionId: '26.4.0', packFormat: 104 },
    { bedrockVersionId: '1.26.71', minEngine: [1, 26, 71], javaVersionId: '26.4.0', packFormat: 104 },
  ])('consistently gates saddle_v2 behind model beta for Bedrock $bedrockVersionId', async ({ bedrockVersionId, minEngine, javaVersionId }) => {
    const meta = { 'manifest.json': json({ header: { name: 'Synthetic', min_engine_version: minEngine } }) };
    const assets = {
      'textures/entity/saddle_v2.png': png,
      'textures/entity/saddle_v2_mers.tga': tga,
      'textures/entity/saddle_v2.texture_set.json': json({
        'minecraft:texture_set': { color: 'saddle_v2', metalness_emissive_roughness_subsurface: 'saddle_v2_mers' },
      }),
    };
    const input = zipSync({ ...meta, ...assets });
    const out = await convertBuffer(input.slice().buffer, 'synthetic.zip', {
      direction: 'bedrock-to-java', javaVersionId, bedrockVersionId,
      enableModelConversion: false, enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true,
    });
    expect(out.report.convertedCount).toBe(0);
    expect(Object.keys(unzipSync(out.buffer))).toEqual([]);
    for (const filename of Object.keys(assets)) {
      expect(out.report.details).toContainEqual({ filename, status: 'skipped', reason: '3D Model conversion is disabled (Beta)' });
    }
  });

  for (const saddleName of ['saddle', 'saddle_v2'] as const) {
    for (const enablePbrConversion of [true, false] as const) {
      for (const order of ['saddle-first', 'sign-first'] as const) {
        it(`R1: does not leak ${saddleName} via non-model color ref when model beta is OFF (PBR=${enablePbrConversion}, ${order})`, async () => {
          const saddlePart: Array<[string, Uint8Array]> = [
            [`textures/entity/${saddleName}.png`, png],
          ];
          const signPart: Array<[string, Uint8Array]> = [
            ['textures/entity/sign.png', png],
            ['textures/entity/sign.texture_set.json', json({
              'minecraft:texture_set': { color: saddleName },
            })],
          ];
          const ordered = order === 'saddle-first' ? [...saddlePart, ...signPart] : [...signPart, ...saddlePart];
          const input = zipSync({ ...bedrockMeta, ...Object.fromEntries(ordered) });
          const out = await convertBuffer(input.slice().buffer, 'r1.zip', {
            direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
            enableModelConversion: false, enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion,
          });
          const files = unzipSync(out.buffer);
          expect(Object.keys(files).filter(f => f.includes('saddle'))).toEqual([]);
          expect(files['assets/minecraft/textures/entity/signs/oak.png']).toBeDefined();
          expect(out.report.details.find(d => d.filename === `textures/entity/${saddleName}.png`)).toMatchObject({
            status: 'skipped',
            reason: '3D Model conversion is disabled (Beta)',
          });
        });
      }
    }
  }

  it('allows non-model oak sign texture_set to read model-gated color source without leaking the saddle asset directly', async () => {
    const input = zipSync({
      ...bedrockMeta,
      'textures/entity/saddle.png': png,
      'textures/entity/sign.texture_set.json': json({
        'minecraft:texture_set': { color: 'saddle' },
      }),
    });
    const out = await convertBuffer(input.slice().buffer, 'r1-read.zip', {
      direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
      enableModelConversion: false, enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true,
    });
    const files = unzipSync(out.buffer);
    expect(files['assets/minecraft/textures/entity/signs/oak.png']).toBeDefined();
    expect(Object.keys(files).filter(f => f.includes('saddle'))).toEqual([]);
  });
});

it('converts the charged creeper layer in both directions only when model conversion is enabled', async () => {
  const armor = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(31));
  const bedrock = 'textures/entity/creeper/creeper_armor.png';
  const java = 'assets/minecraft/' + bedrock;
  for (const enabled of [false, true]) {
    const forward = await run('java-to-bedrock', { ...javaMeta, [java]: armor }, enabled);
    expect(forward.files[bedrock]).toEqual(enabled ? armor : undefined);
    expect(forward.files['textures/entity/creeper/creeper_charged.png']).toBeUndefined();
    for (const source of [bedrock, 'textures/entity/creeper/creeper_charged.png']) {
      const backward = await run('bedrock-to-java', { ...bedrockMeta, [source]: armor }, enabled);
      expect(backward.files[java]).toEqual(enabled ? armor : undefined);
    }
  }
});
