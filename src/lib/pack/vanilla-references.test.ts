import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

const java = 'assets/minecraft/textures/';
const json = (v: unknown) => strToU8(JSON.stringify(v));
const pairs = [
  [java + 'entity/cow/cow_temperate', 'textures/entity/cow/cow_v2', 64],
  [java + 'entity/equipment/humanoid/turtle_scute', 'textures/models/armor/turtle_1', 32],
] as const;

function image(height: number, k = 1, tga = false) {
  const rgba = new Uint8Array(64 * height * k * k * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba.set([tga ? 99 : 41, i / 4, i / (4 * 64 * k), i % 12 ? 255 : 0], i);
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(64 * k, height * k, rgba);
}

async function run(toBedrock: boolean, files: Record<string, Uint8Array>, model = true, format = 104) {
  const pack = toBedrock
    ? { ...files, 'pack.mcmeta': json({ pack: { description: 'fixture', pack_format: format } }) }
    : { ...files, 'manifest.json': json({ format_version: 2, header: { min_engine_version: [1, 26, 70] } }) };
  const result = await convertBuffer(zipSync(pack).slice().buffer, 'test.zip', {
    direction: toBedrock ? 'java-to-bedrock' : 'bedrock-to-java',
    javaVersionId: format === 104 ? '26.4.0' : '1.21.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: true, enableModelConversion: model,
  });
  return { report: result.report, out: unzipSync(result.buffer) };
}

for (const [je, be, height] of pairs) {
  for (const toBedrock of [true, false]) {
    const [src, dst] = toBedrock ? [je, be] : [be, je];
    const norm = toBedrock ? '_n.png' : '_normal.png';
    const targetNorm = toBedrock ? '_normal.png' : '_n.png';
    it('maps ' + src + ' with the winning color and matching PBR', async () => {
      const color = image(height, 3);
      const input = { [src + '.png']: color, [src + '.tga']: image(height, 3, true), [src + norm]: color };
      for (const files of [input, Object.fromEntries(Object.entries(input).reverse())]) {
        const { report, out } = await run(toBedrock, files);
        expect(out[dst + '.png']).toEqual(color);
        expect(out[dst + targetNorm]).toBeDefined();
        expect(report.details.filter(d => d.outputPath === dst + '.png' && d.status === 'converted')).toHaveLength(1);
        expect(report.details.filter(d => d.filename === src + '.tga' && d.status === 'skipped')).toHaveLength(1);
        if (toBedrock) {
          const list = JSON.parse(new TextDecoder().decode(out['textures/textures_list.json']));
          expect(list).toEqual(Object.keys(out).filter(p => /\.(png|tga)$/.test(p)).sort());
        }
      }
    });
    it('skips unverified dimensions and unpaired PBR for ' + src, async () => {
      for (const files of [
        { [src + '.png']: image(height + 1) }, { [src + norm]: image(height) },
        { [src + '.png']: image(height, 2), [src + norm]: image(height) },
      ]) {
        const { report, out } = await run(toBedrock, files);
        expect(out[dst + targetNorm]).toBeUndefined();
        expect(report.details).toContainEqual(expect.objectContaining({ status: 'skipped', warning: true }));
      }
      expect((await run(toBedrock, { [src + '.png']: image(height) }, false)).report.convertedCount).toBe(0);
    });
  }
}

it('keeps pre-equipment armor paths and does not redirect custom cow UVs', async () => {
  const [cow, cowV2] = pairs[0];
  const shell = pairs[1][1] + '.png';
  const old = java + 'models/armor/turtle_layer_1.png';
  expect((await run(false, { [shell]: image(32) }, true, 34)).out[old]).toEqual(image(32));
  expect((await run(true, { [old]: image(32) }, true, 34)).out[shell]).toEqual(image(32));
  const { out, report } = await run(false, {
    [cowV2 + '.png']: image(64),
    'entity/cow.entity.json': json({ 'minecraft:client_entity': { description: { identifier: 'minecraft:cow' } } }),
  });
  expect(out[cow + '.png']).toBeUndefined();
  expect(out[java + 'entity/cow/cow_v2.png']).toEqual(image(64));
  expect(report.details.find(d => d.filename === cowV2 + '.png')?.warning).toBe(true);
});

it('distinguishes the vanilla humanoid shell layer from a custom equipment descriptor', async () => {
  const [je, be] = pairs[1];
  const runLayer = (texture: string) => run(true, {
    [je + '.png']: image(32),
    'assets/minecraft/equipment/turtle_scute.json': json({ layers: { humanoid: [{ texture }] } }),
  });
  expect((await runLayer('minecraft:turtle_scute')).out[be + '.png']).toEqual(image(32));
  const { out, report } = await runLayer('custom:helmet');
  expect(out[be + '.png']).toBeUndefined();
  expect(out['textures/entity/equipment/humanoid/turtle_scute.png']).toEqual(image(32));
  expect(report.details.find(d => d.filename === je + '.png')?.warning).toBe(true);
});
