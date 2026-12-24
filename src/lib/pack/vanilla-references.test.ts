import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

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

for (const toBedrock of [true, false]) {
  const je = java + 'entity/turtle/turtle';
  const be = 'textures/entity/sea_turtle';
  const [src, dst] = toBedrock ? [je, be] : [be, je];
  const n = toBedrock ? '_n.png' : '_normal.png';
  const destN = toBedrock ? '_normal.png' : '_n.png';
  it('aligns adult turtle color and normals by one scaled texel for ' + src, async () => {
    const k = 3, w = 128 * k, h = 64 * k;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([i % w, i / w, 209, i % 5 ? 255 : 85], i * 4);
    const color = encodeRgbaToPngSync(w, h, rgba);
    const files = { [src + '.png']: color, [src + n]: color, [src + '.tga']: image(32, 2 * k, true) };
    for (const input of [files, Object.fromEntries(Object.entries(files).reverse())]) {
      const { out, report } = await run(toBedrock, input);
      expect(out[dst + '.png']).toBeDefined();
      expect(out[dst + destN]).toBeDefined();
      const pixels = decodePngToRgbaSync(out[dst + '.png'])!;
      const normals = decodePngToRgbaSync(out[dst + destN])!;
      expect([pixels.width, pixels.height]).toEqual([w, h]);
      for (const [u, v] of [[0, 33], [69, 35], [34, 1], [6, 43], [0, 22], [27, 35], [3, 6]]) {
        const from = (v * k * w + (u + (toBedrock ? 1 : 0)) * k + 1) * 4;
        const to = from + (toBedrock ? -k : k) * 4;
        expect(pixels.rgba.slice(to, to + 4)).toEqual(rgba.slice(from, from + 4));
        expect(normals.rgba.slice(to, to + 2)).toEqual(rgba.slice(from, from + 2));
      }
      expect(report.details.filter(d => d.outputPath === dst + '.png' && d.status === 'converted')).toHaveLength(1);
      expect(report.details.find(d => d.filename === src + '.tga')?.status).toBe('skipped');
    }
    const bad = await run(toBedrock, { [src + '.png']: color, [src + n]: image(32, 2) });
    expect(bad.out[dst + destN]).toBeUndefined();
    expect(bad.report.details.find(d => d.filename === src + n)?.warning).toBe(true);
    expect((await run(toBedrock, files, false)).report.convertedCount).toBe(0);
  });

  it('preserves baby turtle pixels, custom models and earlier paths for ' + src, async () => {
    const baby = java + 'entity/turtle/turtle_baby.png';
    const babyBe = 'textures/entity/turtle/sea_turtle_baby.png';
    const color = image(64);
    const result = await run(toBedrock, { [toBedrock ? baby : babyBe]: color });
    expect(result.out[toBedrock ? babyBe : baby]).toEqual(color);
    const sheet = image(32, 2);
    const override = toBedrock
      ? 'assets/minecraft/optifine/cem/turtle.jem' : 'models/entity/turtle.geo.json';
    const custom = await run(toBedrock, { [src + '.png']: sheet, [override]: json({ 'geometry.turtle': {} }) });
    expect(custom.out[dst + '.png']).toBeUndefined();
    expect(custom.report.details.find(d => d.filename === src + '.png')?.warning).toBe(true);
    expect((await run(toBedrock, { [src + '.png']: sheet }, true, 34)).out[dst + '.png']).toBeUndefined();
    const bad = await run(toBedrock, { [src + '.png']: image(32) });
    expect(bad.report.convertedCount).toBe(0);
    expect(bad.report.details.find(d => d.filename === src + '.png')?.warning).toBe(true);
  });
}

for (const toBedrock of [true, false]) {
  it('routes worn metal horse armor independently of icons and the legacy horse sheet ' + (toBedrock ? 'to Bedrock' : 'to Java'), async () => {
    const inputs: Record<string, Uint8Array> = {};
    const outputs: Record<string, Uint8Array> = {};
    for (const material of ['iron', 'copper', 'gold', 'diamond', 'netherite']) {
      const je = java + 'entity/equipment/horse_body/' + material;
      const be = 'textures/entity/horse2/armor/horse_armor_' + material;
      const [src, dst] = toBedrock ? [je, be] : [be, je];
      const color = image(64);
      inputs[src + '.png'] = outputs[dst + '.png'] = color;
      inputs[src + (toBedrock ? '_n.png' : '_normal.png')] = color;
      if (toBedrock) {
        inputs['assets/minecraft/equipment/' + material + '.json'] = json({ layers: { horse_body: [{ texture: 'minecraft:' + material }] } });
      } else {
        inputs[be.replace('/horse2/', '/horse/') + '.png'] = image(64, 2);
      }
      const icon = java + 'item/' + (material === 'gold' ? 'golden' : material) + '_horse_armor.png';
      const inventory = 'textures/items/' + material + '_horse_armor.png';
      inputs[toBedrock ? icon : inventory] = outputs[toBedrock ? inventory : icon] = image(64);
    }
    for (const files of [inputs, Object.fromEntries(Object.entries(inputs).reverse())]) {
      const { out, report } = await run(toBedrock, files);
      for (const [path, color] of Object.entries(outputs)) {
        expect(out[path], path).toEqual(color);
        if (path.includes('/entity/')) {
          expect(out[path.slice(0, -4) + (toBedrock ? '_normal.png' : '_n.png')]).toBeDefined();
          expect(report.details.filter(d => d.status === 'converted' && d.outputPath === path)).toHaveLength(1);
        }
      }
    }
    const off = await run(toBedrock, inputs, false);
    for (const path of Object.keys(outputs)) {
      if (path.includes('/entity/')) expect(off.out[path]).toBeUndefined();
      else expect(off.out[path]).toEqual(outputs[path]);
    }
  });
}

it('keeps the previous route for custom horse geometry and equipment', async () => {
  const je = java + 'entity/equipment/horse_body/iron.png';
  const be = 'textures/entity/horse2/armor/horse_armor_iron.png';
  const custom = await run(true, {
    [je]: image(64),
    'assets/minecraft/equipment/iron.json': json({ layers: { horse_body: [{ texture: 'custom:armor' }] } }),
  });
  expect(custom.out[be]).toBeUndefined();
  expect(custom.report.details.find(d => d.filename === je)?.warning).toBe(true);
  const geo = await run(false, { [be]: image(64), 'models/entity/alt.geo.json': json({ 'geometry.horse.v3': {} }) });
  expect(geo.out[je]).toBeUndefined();
  expect(geo.report.details.find(d => d.filename === be)?.warning).toBe(true);
});
