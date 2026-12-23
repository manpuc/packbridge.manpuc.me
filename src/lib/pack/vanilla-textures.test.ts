import { expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionDirection } from './types';

const java = 'assets/minecraft/textures/';
const jeEntity = java + 'entity/';
const beEntity = 'textures/entity/';
const toJson = (value: unknown) => strToU8(JSON.stringify(value));
const jeMeta = { 'pack.mcmeta': toJson({ pack: { pack_format: 104, description: 'Synthetic' } }) };
const beMeta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 70] } }) };
const rgba = (r: number, g: number, b: number, a = 255) => [r, g, b, a];

function texture(width: number, height: number, scale: number, faces: Array<[number, number, number[]]>, tga = false) {
  const pixelWidth = width * scale;
  const pixels = new Uint8Array(pixelWidth * height * scale * 4);
  for (const [x, y, color] of faces) {
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      pixels.set(color, ((y * scale + dy) * pixelWidth + x * scale + dx) * 4);
    }
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(pixelWidth, height * scale, pixels);
}

function pixel(image: NonNullable<ReturnType<typeof decodePngToRgbaSync>>, x: number, y: number, scale = 1) {
  const offset = (y * scale * image.width + x * scale) * 4;
  return Array.from(image.rgba.subarray(offset, offset + 4));
}

async function convert(direction: ConversionDirection, input: Record<string, Uint8Array>, enableModelConversion = true) {
  const pack = zipSync({ ...(direction === 'java-to-bedrock' ? jeMeta : beMeta), ...input });
  const output = await convertBuffer(pack.slice().buffer, 'synthetic.zip', {
    direction, javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion, enablePbrConversion: true,
  });
  return { ...output, files: unzipSync(output.buffer) };
}

it.each([1, 2])('keeps zombie and husk face texels and alpha at scale %s in both directions', async (scale) => {
  // Head front, torso front, arm front, and leg front in the shared vanilla atlas.
  const faces: Array<[number, number, number[]]> = [
    [9, 9, rgba(151, 20, 43)], [21, 21, rgba(30, 101, 32, 127)],
    [45, 21, rgba(35, 32, 132)], [5, 21, rgba(5, 66, 197, 161)],
  ];
  const j = texture(64, 64, scale, faces);
  const b = texture(64, 32, scale, faces);
  for (const mob of ['zombie', 'husk']) {
    const path = 'zombie/' + mob + '.png';
    const toBedrock = await convert('java-to-bedrock', { [jeEntity + path]: j });
    const toJava = await convert('bedrock-to-java', { [beEntity + path]: b });
    expect(toBedrock.files[beEntity + path]).toEqual(b);
    expect(toJava.files[jeEntity + path]).toEqual(j);
  }
});

it.each([1, 2])('combines and splits adult sheep faces in both directions at scale %s', async (scale) => {
  const safe = 'sheep/sheep';
  const head: [number, number, number[]] = [9, 9, rgba(162, 91, 63)];
  const under: [number, number, number[]] = [1, 3, rgba(211, 218, 228)];
  const woolFaces: Array<[number, number, number[]]> = [
    [7, 9, rgba(101, 120, 155)], [34, 16, rgba(33, 74, 80)], [5, 23, rgba(90, 80, 70, 145)],
  ];
  const input = {
    [jeEntity + safe + '.png']: texture(64, 32, scale, [head, under]),
    [jeEntity + safe + '_wool.png']: texture(64, 32, scale, woolFaces),
    [jeEntity + safe + '_wool_undercoat.png']: texture(64, 32, scale, [under]),
  };
  const merged = await convert('java-to-bedrock', input);
  const tga = beEntity + safe + '.tga';
  const output = decodeTgaToRgba(merged.files[tga])!;
  expect([output.width, output.height]).toEqual([64 * scale, 64 * scale]);
  expect(pixel(output, head[0], head[1], scale)).toEqual([...head[2].slice(0, 3), 3]);
  expect(pixel(output, under[0], under[1], scale)).toEqual(under[2]);
  for (const [x, y, color] of woolFaces) expect(pixel(output, x, y + 32, scale)).toEqual(color);
  const split = await convert('bedrock-to-java', { [tga]: merged.files[tga] });
  for (const [path, data] of Object.entries(input)) expect(split.files[path]).toEqual(data);
  expect(merged.report.details.filter(d => d.reason === 'Merged with the matching texture')).toHaveLength(2);
});

it.each([1, 2])('routes current donkey faces and baby names without resampling at scale %s', async (scale) => {
  const faces: Array<[number, number, number[]]> = [
    [23, 40, rgba(9, 20, 31)], [51, 29, rgba(40, 55, 72, 157)], [9, 21, rgba(83, 91, 102)],
  ];
  const saddleFace: [number, number, number[]] = [40, 12, rgba(198, 34, 59, 152)];
  const saddlePath = jeEntity + 'equipment/donkey_saddle/saddle.png';
  const saddle = texture(64, 64, scale, [saddleFace]);
  const ad = texture(64, 64, scale, faces);
  const combined = texture(64, 64, scale, [...faces, saddleFace]);
  const baby = texture(64, 64, scale, [[11, 11, rgba(19, 51, 48)], [15, 47, rgba(4, 67, 129, 107)]]);
  const b = await convert('java-to-bedrock', {
    [jeEntity + 'horse/donkey.png']: ad, [jeEntity + 'horse/donkey_baby.png']: baby, [saddlePath]: saddle,
  });
  expect(b.files[beEntity + 'horse2/donkey.png']).toEqual(combined);
  expect(b.files[beEntity + 'horse2/donkey_baby.png']).toEqual(baby);
  const j = await convert('bedrock-to-java', {
    [beEntity + 'horse/donkey.png']: texture(128, 128, 1, faces),
    [beEntity + 'horse2/donkey.png']: combined, [beEntity + 'horse2/donkey_baby.png']: baby,
  });
  expect(j.files[jeEntity + 'horse/donkey.png']).toEqual(ad);
  expect(j.files[saddlePath]).toEqual(saddle);
  expect(j.files[jeEntity + 'horse/donkey_baby.png']).toEqual(baby);
  expect(j.report.details.find(d => d.filename === beEntity + 'horse/donkey.png')).toMatchObject({ status: 'skipped', warning: true });
});

it('does not claim vanilla-compatible UVs for differently sized textures or unpaired sheep layers, and leaves custom UVs intact', async () => {
  const zombie = beEntity + 'zombie/zombie.png';
  const b = await convert('bedrock-to-java', {
    [zombie]: texture(64, 32, 1, []),
    'entity/demo.entity.json': toJson({ 'minecraft:client_entity': { description: {
      identifier: 'demo:custom', textures: { default: 'textures/entity/zombie/zombie' },
    } } }),
  });
  expect(b.files[jeEntity + 'zombie/zombie.png']).toEqual(texture(64, 32, 1, []));
  expect(b.report.details.find(d => d.filename === zombie)).toMatchObject({ status: 'converted', warning: true });
  const j = await convert('java-to-bedrock', {
    [jeEntity + 'sheep/sheep.png']: texture(64, 32, 1, []),
    [jeEntity + 'zombie/zombie.png']: texture(16, 16, 1, []),
  });
  expect(j.report.convertedCount).toBe(0);
  expect(j.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
});

it.each([1, 2])('round-trips the four leather icons and two independent equipment sheets at scale %s', async (scale) => {
  const items = ['helmet', 'chestplate', 'leggings', 'boots'].map(part => ({
    java: java + 'item/leather_' + part, bedrock: 'textures/items/leather_' + part, width: 16, height: 16, marker: 3,
  }));
  const equipment = ['humanoid', 'humanoid_leggings'].map((part, index) => ({
    java: jeEntity + 'equipment/' + part + '/leather', bedrock: 'textures/models/armor/leather_' + (index + 1),
    width: 64, height: 32, marker: 1,
  }));
  const input: Record<string, Uint8Array> = {};
  const out: Record<string, Uint8Array> = {};
  for (const [index, item] of [...items, ...equipment].entries()) {
    const dyePixel = rgba(80 + index, 80 + index, 80 + index);
    const fixedPixel = rgba(46 + index, 82, 59);
    input[item.java + '.png'] = texture(item.width, item.height, scale, [[1, 1, dyePixel]]);
    input[item.java + '_overlay.png'] = texture(item.width, item.height, scale, [[2, 3, fixedPixel]]);
    out[item.bedrock + '.tga'] = texture(item.width, item.height, scale, [[1, 1, dyePixel], [2, 3, [...fixedPixel.slice(0, 3), item.marker]]], true);
  }
  const b = await convert('java-to-bedrock', input);
  for (const [path, data] of Object.entries(out)) expect(b.files[path]).toEqual(data);
  const j = await convert('bedrock-to-java', out);
  for (const [path, data] of Object.entries(input)) {
    const actual = decodePngToRgbaSync(j.files[path])!;
    const expected = decodePngToRgbaSync(data)!;
    expect([actual.width, actual.height]).toEqual([expected.width, expected.height]);
    // Unused RGB under transparent pixels has no rendering semantics.
    for (const [x, y] of [[1, 1], [2, 3]]) {
      const a = pixel(actual, x, y, scale);
      const e = pixel(expected, x, y, scale);
      expect(e[3] ? a : a[3]).toEqual(e[3] ? e : 0);
    }
  }
});

it('preserves partial alpha or ambiguous leather colors and reports the unavailable split', async () => {
  const j = java + 'item/leather_chestplate';
  const b = 'textures/items/leather_chestplate';
  const out = await convert('java-to-bedrock', {
    [j + '.png']: texture(16, 16, 1, [[1, 1, rgba(80, 80, 80, 127)]]),
    [j + '_overlay.png']: texture(16, 16, 1, [[2, 2, rgba(45, 50, 21, 191)]]),
  }, false);
  expect(out.files[b + '.tga']).toBeUndefined();
  const image = decodePngToRgbaSync(out.files[b + '.png'])!;
  expect(pixel(image, 1, 1)).toEqual(rgba(80, 80, 80, 127));
  expect(pixel(image, 2, 2)).toEqual(rgba(45, 50, 21, 191));
  expect(out.report.details.find(d => d.filename === j + '.png')).toMatchObject({ status: 'converted', warning: true });
  const opaque = texture(16, 16, 1, [[2, 2, rgba(99, 89, 72, 127)]], true);
  const rev = await convert('bedrock-to-java', { [b + '.tga']: opaque }, false);
  expect(pixel(decodePngToRgbaSync(rev.files[j + '.png'])!, 2, 2)).toEqual(rgba(99, 89, 72, 127));
  expect(pixel(decodePngToRgbaSync(rev.files[j + '_overlay.png'])!, 2, 2)).toEqual([0, 0, 0, 0]);
  expect(rev.report.details.find(d => d.filename === b + '.tga')).toMatchObject({ status: 'converted', warning: true });
});

it('prefers the tga leather texture over a coexisting png and counts only the winner', async () => {
  const png = texture(16, 16, 1, [[1, 1, rgba(80, 80, 80)]]);
  const tga = texture(16, 16, 1, [[1, 1, rgba(80, 80, 80)], [2, 3, [46, 82, 59, 3]]], true);
  const out = await convert('bedrock-to-java', {
    'textures/items/leather_chestplate.png': png,
    'textures/items/leather_chestplate.tga': tga,
  });
  const details = out.report.details.filter((d) => d.filename.includes('leather_chestplate'));
  expect(details.filter((d) => d.status === 'converted').length).toBeGreaterThan(0);
  expect(details.some((d) => d.status === 'skipped' && d.warning)).toBe(true);
  expect(out.files[java + 'item/leather_chestplate_overlay.png']).toBeDefined();
});

it('skips legacy Bedrock saddle png/tga/PBR with warnings instead of mapping to camel_husk_saddle', async () => {
  const input = {
    [beEntity + 'saddle.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle.tga']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]], true),
    [beEntity + 'saddle_mers.tga']: texture(16, 16, 1, [[1, 1, rgba(0, 0, 128)]], true),
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle', metalness_emissive_roughness_subsurface: 'saddle_mers' },
    }),
  };
  const out = await convert('bedrock-to-java', input);
  expect(out.report.convertedCount).toBe(0);
  expect(out.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(out.files)).toEqual([]);
  for (const filename of Object.keys(input)) {
    expect(out.report.details.find(d => d.filename === filename)).toMatchObject({ status: 'skipped', warning: true });
  }
});

it('skips legacy Bedrock saddle color alias and normal map PBR group without leaking to camel_husk_saddle', async () => {
  const input = {
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle_custom_color', normal: 'saddle_normal_custom' },
    }),
    [beEntity + 'saddle_custom_color.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle_normal_custom.tga']: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true),
  };
  const out = await convert('bedrock-to-java', input);
  expect(out.report.convertedCount).toBe(0);
  expect(out.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(out.files)).toEqual([]);
  for (const filename of Object.keys(input)) {
    expect(out.report.details.find(d => d.filename === filename)).toMatchObject({ status: 'skipped', warning: true });
  }
});

it('skips the 9 unsupported Java per-entity saddles and their LabPBR maps instead of falling back to shared saddle.png', async () => {
  const mobs = ['camel_husk', 'camel', 'horse', 'mule', 'nautilus', 'pig', 'skeleton_horse', 'strider', 'zombie_horse'];
  const input: Record<string, Uint8Array> = {};
  for (const mob of mobs) {
    input[`${jeEntity}equipment/${mob}_saddle/saddle.png`] = texture(16, 16, 1, [[1, 1, rgba(100, 60, 30)]]);
  }
  input[`${jeEntity}equipment/pig_saddle/saddle_s.png`] = texture(16, 16, 1, [[1, 1, rgba(128, 0, 0)]]);
  input[`${jeEntity}equipment/pig_saddle/saddle_n.png`] = texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]]);

  const out = await convert('java-to-bedrock', input);
  expect(out.report.convertedCount).toBe(0);
  expect(out.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(out.files)).toEqual([]);
  for (const filename of Object.keys(input)) {
    expect(out.report.details.find(d => d.filename === filename)).toMatchObject({ status: 'skipped', warning: true });
  }
});

it('scopes the C1-0 saddle guard strictly to Java 26.4 <-> Bedrock 1.26.70', async () => {
  const oldJeMeta = { 'pack.mcmeta': toJson({ pack: { pack_format: 103, description: 'Synthetic' } }) };
  const oldBeMeta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 60] } }) };

  const bePack = zipSync({ ...oldBeMeta, [beEntity + 'saddle.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]) });
  const beRes = await convertBuffer(bePack.slice().buffer, 'old-be.zip', {
    direction: 'bedrock-to-java', javaVersionId: '26.3.0', bedrockVersionId: '1.26.60',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: true,
  });
  expect(unzipSync(beRes.buffer)[`${jeEntity}equipment/camel_husk_saddle/saddle.png`]).toBeDefined();

  const jePack = zipSync({ ...oldJeMeta, [`${jeEntity}equipment/pig_saddle/saddle.png`]: texture(16, 16, 1, [[1, 1, rgba(100, 60, 30)]]) });
  const jeRes = await convertBuffer(jePack.slice().buffer, 'old-je.zip', {
    direction: 'java-to-bedrock', javaVersionId: '26.3.0', bedrockVersionId: '1.26.60',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: true,
  });
  expect(unzipSync(jeRes.buffer)[beEntity + 'saddle.png']).toBeDefined();

  const be71Meta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 71] } }) };
  const be71Pack = zipSync({ ...be71Meta, [beEntity + 'saddle.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]) });
  const be71Res = await convertBuffer(be71Pack.slice().buffer, 'be71.zip', {
    direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.71',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: true,
  });
  expect(unzipSync(be71Res.buffer)[`${jeEntity}equipment/camel_husk_saddle/saddle.png`]).toBeDefined();
});

it('skips uppercase saddle paths in both directions instead of bypassing the guard', async () => {
  const beUpper = 'textures/Entity/saddle.png';
  const beOut = await convert('bedrock-to-java', {
    [beUpper]: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
  });
  expect(beOut.report.convertedCount).toBe(0);
  expect(beOut.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(beOut.files)).toEqual([]);
  expect(beOut.report.details.find(d => d.filename === beUpper)).toMatchObject({ status: 'skipped', warning: true });

  const jeUpper = 'assets/minecraft/textures/Entity/equipment/pig_saddle/saddle.png';
  const jeOut = await convert('java-to-bedrock', {
    [jeUpper]: texture(16, 16, 1, [[1, 1, rgba(100, 60, 30)]]),
  });
  expect(jeOut.report.convertedCount).toBe(0);
  expect(jeOut.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(jeOut.files)).toEqual([]);
  expect(jeOut.report.details.find(d => d.filename === jeUpper)).toMatchObject({ status: 'skipped', warning: true });
});

it('deduplicates skips for shared PBR maps and does not skip them when converted by an oak sign', async () => {
  const sharedNormal = beEntity + 'shared_normal.tga';
  const sharedInput: Record<string, Uint8Array> = {
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle', normal: 'shared_normal' },
    }),
    [beEntity + 'sign.png']: texture(16, 16, 1, [[1, 1, rgba(160, 120, 80)]]),
    [beEntity + 'sign.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'sign', normal: 'shared_normal' },
    }),
    [sharedNormal]: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true),
  };
  const withSign = await convert('bedrock-to-java', sharedInput);
  expect(withSign.files[`${jeEntity}signs/oak.png`]).toBeDefined();
  expect(withSign.files[`${jeEntity}signs/oak_n.png`]).toBeDefined();
  expect(withSign.report.details.filter(d => d.filename === sharedNormal && d.status === 'skipped')).toEqual([]);

  const twoUnsupported = await convert('bedrock-to-java', {
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle', normal: 'shared_normal' },
    }),
    'custom/unmapped.texture_set.json': toJson({
      'minecraft:texture_set': { color: 'unmapped', normal: 'textures/entity/shared_normal' },
    }),
    [sharedNormal]: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true),
  });
  const sharedSkips = twoUnsupported.report.details.filter(d => d.filename === sharedNormal && d.status === 'skipped');
  expect(sharedSkips).toHaveLength(1);
  expect(sharedSkips[0]).toMatchObject({ status: 'skipped', warning: true });
});

it('classifies saddle PNG/TGA conflicts and dedicated color aliases consistently with base saddle present', async () => {
  const input = {
    [beEntity + 'saddle.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle_mers.png']: texture(16, 16, 1, [[1, 1, rgba(0, 0, 128)]]),
    [beEntity + 'saddle_mers.tga']: texture(16, 16, 1, [[1, 1, rgba(0, 0, 128)]], true),
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle_custom_color', normal: 'saddle_normal_custom' },
    }),
    [beEntity + 'saddle_custom_color.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle_custom_color.tga']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]], true),
    [beEntity + 'saddle_normal_custom.png']: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]]),
    [beEntity + 'saddle_normal_custom.tga']: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true),
  };
  const out = await convert('bedrock-to-java', input);
  expect(out.report.convertedCount).toBe(0);
  expect(out.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(out.files)).toEqual([]);
  for (const filename of Object.keys(input)) {
    const matches = out.report.details.filter(d => d.filename === filename);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      status: 'skipped',
      warning: true,
      reason: 'Legacy Bedrock shared saddle texture does not map to a single Java entity saddle',
    });
  }
});

it('R2: skips saddle custom_color alias even when PBR conversion is OFF', async () => {
  const beMeta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 70] } }) };
  const input = {
    ...beMeta,
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle_custom_color', normal: 'saddle_normal_custom' },
    }),
    [beEntity + 'saddle_custom_color.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle_normal_custom.tga']: texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true),
  };
  const res = await convertBuffer(zipSync(input).slice().buffer, 'r2.zip', {
    direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: false,
  });
  expect(res.report.convertedCount).toBe(0);
  expect(res.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(unzipSync(res.buffer))).toEqual([]);
  expect(res.report.details.find(d => d.filename === beEntity + 'saddle_custom_color.png')).toMatchObject({
    status: 'skipped',
    warning: true,
    reason: 'Legacy Bedrock shared saddle texture does not map to a single Java entity saddle',
  });
});

it('R3: counts 3 skips (not 4) when legacy saddle body is also referenced as heightmap', async () => {
  const beMeta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 70] } }) };
  const input = {
    ...beMeta,
    [beEntity + 'saddle.png']: texture(16, 16, 1, [[1, 1, rgba(120, 80, 40)]]),
    [beEntity + 'saddle.texture_set.json']: toJson({
      'minecraft:texture_set': { color: 'saddle', heightmap: 'saddle' },
    }),
  };
  const res = await convertBuffer(zipSync(input).slice().buffer, 'r3.zip', {
    direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: true,
  });
  expect(res.report.totalFiles).toBe(3);
  expect(res.report.convertedCount).toBe(0);
  expect(res.report.skippedCount).toBe(3);
  expect(res.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
  expect(Object.keys(unzipSync(res.buffer))).toEqual([]);
  expect(res.report.details.filter(d => d.filename === beEntity + 'saddle.png')).toHaveLength(1);
});

it.each(['saddle-first', 'sign-first'] as const)(
  'R4: ensures conversion wins over skip for shared_normal in both ZIP orders (%s)',
  async (order) => {
    const beMeta = { 'manifest.json': toJson({ format_version: 2, header: { name: 'Synthetic', min_engine_version: [1, 26, 70] } }) };
    const sharedNormal = beEntity + 'shared_normal.tga';
    const saddlePart: Array<[string, Uint8Array]> = [
      [beEntity + 'saddle.texture_set.json', toJson({
        'minecraft:texture_set': { color: 'saddle', normal: 'shared_normal' },
      })],
    ];
    const signPart: Array<[string, Uint8Array]> = [
      [beEntity + 'sign.png', texture(16, 16, 1, [[1, 1, rgba(160, 120, 80)]])],
      [beEntity + 'sign.texture_set.json', toJson({
        'minecraft:texture_set': { color: 'sign', normal: 'shared_normal' },
      })],
      [sharedNormal, texture(16, 16, 1, [[1, 1, rgba(128, 128, 255)]], true)],
    ];
    const ordered = order === 'saddle-first' ? [...saddlePart, ...signPart] : [...signPart, ...saddlePart];
    const res = await convertBuffer(zipSync({ ...beMeta, ...Object.fromEntries(ordered) }).slice().buffer, 'r4.zip', {
      direction: 'bedrock-to-java', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
      enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: true,
    });
    const files = unzipSync(res.buffer);
    expect(files[`${jeEntity}signs/oak.png`]).toBeDefined();
    expect(files[`${jeEntity}signs/oak_n.png`]).toBeDefined();
    expect(res.report.details.filter(d => d.filename === sharedNormal && d.status === 'converted')).toHaveLength(1);
    expect(res.report.details.filter(d => d.filename === sharedNormal && d.status === 'skipped')).toEqual([]);
    expect(res.report.skippedCount).toBe(1);
  }
);
