import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { parseJsonc } from './metadata';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import { BEDROCK_VERSIONS, JAVA_VERSIONS } from './versions';

const je = 'assets/minecraft/textures/';
const be = 'textures/entity/';
const png = encodeRgbaToPngSync(16, 32, new Uint8Array(16 * 32 * 4).fill(87));
const alt = encodeRgbaToPngSync(32, 16, new Uint8Array(32 * 16 * 4).fill(41));
const tga = encodeRgbaToTgaSync(16, 16, new Uint8Array(16 * 16 * 4).fill(172));
const json = (value: unknown) => strToU8(JSON.stringify(value));

async function run(edition: 'je' | 'be', source: string, target: string, files: Record<string, Uint8Array>,
  model: boolean | null = false, pbr = false, reversed = false) {
  const java = edition === 'je';
  const meta = java ? 'pack.mcmeta' : 'manifest.json';
  const input = {
    [meta]: java
      ? json({ pack: { pack_format: JAVA_VERSIONS.find(v => v.id === source)!.packFormat, description: 'Test' } })
      : json({ header: { name: 'Test', min_engine_version: source.split('.').map(Number) } }),
    ...files,
  };
  const zip = zipSync(reversed ? Object.fromEntries(Object.entries(input).reverse()) : input);
  const { buffer, report } = await convertBuffer(zip.slice().buffer, java ? 'pack.zip' : 'pack.mcpack', {
    ...(java ? { direction: 'java-to-java', javaVersionId: target, sourceJavaVersionId: source }
      : { direction: 'bedrock-to-bedrock', bedrockVersionId: target, sourceBedrockVersionId: source }),
    enableGuiConversion: false, enableAudioReencode: false, ...(model === null ? {} : { enableModelConversion: model }), enablePbrConversion: pbr,
  });
  expect(report.errorCount).toBe(0);
  return { out: unzipSync(buffer), report, input };
}

it.each([
  ['1.13.0', '1.14.0', 'entity/sign', 'entity/signs/oak'],
  ['1.21.11', '26.1.0', 'entity/enchanting_table_book', 'entity/enchantment/enchanting_table_book'],
  ['1.12.2', '1.13.0', 'entity/llama/llama_white', 'entity/llama/white'],
  ['1.12.2', '26.4.0', 'entity/llama/decor/decor_silver', 'entity/equipment/llama_body/light_gray'],
  ['1.8.0', '26.4.0', 'entity/snowman', 'entity/snow_golem/snow_golem'],
  ['1.14.0', '1.15.0', 'entity/iron_golem', 'entity/iron_golem/iron_golem'],
  ['1.16.2', '1.17.0', 'entity/squid', 'entity/squid/squid'],
  ['1.21.0', '1.21.2', 'entity/wolf/wolf_armor_overlay', 'entity/equipment/wolf_body/armadillo_scute_overlay'],
  ['1.21.0', '26.4.0', 'models/armor/leather_layer_2_overlay', 'entity/equipment/humanoid_leggings/leather_overlay'],
  ['1.21.0', '1.21.2', 'entity/horse/armor/horse_armor_gold', 'entity/equipment/horse_body/gold'],
  ['1.21.4', '1.21.5', 'entity/chicken', 'entity/chicken/temperate_chicken'],
  ['1.21.4', '26.4.0', 'entity/chicken', 'entity/chicken/chicken_temperate'],
  ['1.21.11', '26.1.0', 'entity/fox/snow_fox_sleep', 'entity/fox/fox_snow_sleep'],
  ['1.21.11', '26.1.0', 'entity/panda/playful_panda', 'entity/panda/panda_playful'],
  ['1.21.11', '26.1.0', 'entity/copper_golem/weathered_copper_golem_eyes', 'entity/copper_golem/copper_golem_eyes_weathered'],
])('moves %s ↔ %s %s and companions using the active source name', async (from, to, a, b) => {
  for (const [source, target, first, second] of [[from, to, je + a, je + b], [to, from, je + b, je + a]]) {
    for (const enabled of [false, true]) {
      const input = {
        [first + '.png']: png, [first + '_n.png']: alt, [first + '.png.mcmeta']: json({ texture: { blur: true } }),
        [second + '.png']: alt, [second + '_s.png']: alt,
      };
      const { out } = await run('je', source, target, input, enabled, enabled, enabled);
      for (const suffix of ['.png', '_n.png', '.png.mcmeta']) {
        expect(out[second + suffix], second + suffix).toEqual(input[first + suffix]);
        expect(out[first + suffix]).toBeUndefined();
      }
      expect(out[second + '_s.png']).toBeUndefined();
    }
  }
});

it.each(['1.12.2', '1.21.11', '26.4.0', '1.26.70'])('keeps a same-version %s pack and custom paths intact', async version => {
  const java = version !== '1.26.70';
  const files: Record<string, Uint8Array> = java ? {
    [je + 'models/armor/iron_layer_1.png']: png,
    [je + 'entity/equipment/humanoid/iron.png']: alt,
    [je + 'entity/llama/llama_white.png']: png,
    [je + 'entity/llama/white.png']: alt,
    'assets/minecraft/optifine/cem/llama.jem': json({ texture: 'textures/entity/llama/white.png' }),
  } : {
    [be + 'chicken.png']: png, [be + 'chicken/chicken.tga']: tga,
    'models/entity/chicken.geo.json': json({ 'minecraft:geometry': [] }),
    'subpacks/hi/textures/entity/chicken.png': alt,
  };
  for (const enabled of [false, true]) {
    const { input, out } = await run(java ? 'je' : 'be', version, version, files, enabled, enabled, enabled);
    expect(Object.fromEntries(Object.entries(out).filter(([name]) => !name.endsWith('/')))).toEqual(input);
  }
});

it('keeps explicitly bound model textures, user identifiers and unrelated assets independent', async () => {
  const path = je + 'entity/blaze.png';
  const files = {
    [path]: alt,
    'assets/minecraft/optifine/cem/blaze.jem': json({ texture: 'minecraft:entity/blaze' }),
    'assets/demo/textures/entity/blaze.png': png,
    [je + 'entity/blaze/custom.png']: png,
    [je + 'item/blaze.png']: png,
  };
  const { out, report } = await run('je', '1.21.11', '26.4.0', files);
  for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
  expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
});

it.each([
  ['je', '26.4.0', '26.3.0', je + 'entity/zombie/frostbite_baby.png'],
  ['je', '26.2.0', '26.1.0', je + 'entity/sulfur_cube/sulfur_cube_outer.png'],
  ['je', '26.1.0', '1.21.11', je + 'entity/chicken/chicken_warm_baby.png'],
  ['je', '1.21.5', '1.21.4', je + 'entity/chicken/warm_chicken.png'],
  ['je', '1.21.4', '1.21.5', je + 'entity/cow/cow.png'],
  ['je', '26.1.0', '1.21.11', je + 'entity/rabbit/rabbit_white.png'],
  ['je', '1.15.0', '1.16.0', je + 'entity/zombie_pigman.png'],
  ['be', '1.26.70', '1.26.60', be + 'frostbite/frostbite.png'],
  ['be', '1.26.60', '1.21.50', be + 'wolf/wolf_baby.png'],
  ['be', '1.21.50', '1.21.0', be + 'creaking/creaking.png'],
] as const)('preserves and flags unavailable or changed %s %s → %s %s', async (edition, source, target, path) => {
  const { out, report } = await run(edition, source, target, { [path]: png });
  expect(out[path]).toEqual(png);
  expect(report.details.find(d => d.filename === path)).toMatchObject({ warning: true, outputPath: path });
});

it.each([1, 2, 3, 4, 8, 16])('pads and restores the pig and saddle canvases at %dx without stretching', async scale => {
  const w = scale * 64;
  const pixels = new Uint8Array(w * w * 2);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 17 + (i >> 9)) & 255;
  const small = encodeRgbaToPngSync(w, w / 2, pixels);
  const a = je + 'entity/pig/pig';
  const b = je + 'entity/pig/pig_temperate';
  const c = je + 'entity/equipment/pig_saddle/saddle';
  const files = { [a + '.png']: small, [a + '_n.png']: small, [a + '_saddle.png']: small };
  const { out } = await run('je', '1.21.4', '26.4.0', files, true, true);
  const back: Record<string, Uint8Array> = {};
  for (const name of [b + '.png', b + '_n.png', c + '.png']) {
    expect(out[name], name).toBeDefined();
    const image = decodePngToRgbaSync(out[name])!;
    expect([image.width, image.height]).toEqual([w, w]);
    expect(image.rgba.every((v, i) => v === (pixels[i] ?? 0))).toBe(true);
    back[name] = out[name];
  }
  const { out: old } = await run('je', '26.4.0', '1.21.4', back, false, false, true);
  for (const name of Object.keys(files)) expect(old[name]).toEqual(small);
});

it('does not partially move a malformed, animated, non-uniform or lossy pig family', async () => {
  const a = je + 'entity/pig/pig';
  const b = je + 'entity/pig/temperate_pig';
  const small = encodeRgbaToPngSync(64, 32, new Uint8Array(8192).fill(65));
  const big = encodeRgbaToPngSync(64, 64, new Uint8Array(16384).fill(65));
  const huge = small.slice();
  new DataView(huge.buffer).setUint32(16, 8193);
  for (const other of [png, huge, small.slice(0, 33), big]) {
    const files = { [a + '.png']: small, [a + '_s.png']: other };
    const { out, report } = await run('je', '1.21.4', '1.21.5', files);
    expect(out[a + '.png']).toEqual(small);
    expect(out[a + '_s.png']).toEqual(other);
    expect(out[b + '.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === a + '.png')?.warning).toBe(true);
  }
  for (const [source, target, name, image] of [
    ['1.21.5', '1.21.4', b, big], ['1.21.4', '1.21.5', a, small],
  ] as const) {
    const { out, report } = await run('je', source, target, {
      [name + '.png']: image, ...(name === a ? { [a + '.png.mcmeta']: json({ animation: {} }) } : {}),
    });
    expect(out[name + '.png']).toEqual(image);
    expect(report.details.find(d => d.filename === name + '.png')?.warning).toBe(true);
  }
});

it.each([
  ['1.12.0', '1.14.0', 'wither_boss/wither_armor', 'wither_boss/wither_armor_white'],
  ['1.21.50', '1.26.50', 'chicken', 'chicken/chicken'],
  ['1.21.50', '1.26.70', 'polarbear', 'polar_bear'],
  ['1.21.50', '1.26.60', 'slime/magmacube', 'slime/magmacube_v2'],
])('moves active Bedrock slots and PBR references %s ↔ %s %s', async (from, to, a, b) => {
  for (const [source, target, x, y] of [[from, to, a, b], [to, from, b, a]]) {
    for (const enabled of [true, false]) {
      const name = x.split('/').pop()!;
      const final = y.split('/').pop()!;
      const set = { color: name, normal: name + '_normal', metalness_emissive_roughness: [0, 2, 7] };
      const files = {
        [be + x + '.tga']: tga, [be + y + '.png']: alt,
        [be + x + '_normal.png']: png,
        [be + x + '.texture_set.json']: json({ 'minecraft:texture_set': set }),
        ['subpacks/hi/' + be + x + '.png']: alt,
        'textures/textures_list.json': json([be + x, be + x + '_normal.png', 'textures/items/apple']),
      };
      const { out } = await run('be', source, target, files, enabled, !enabled, enabled);
      expect(out[be + y + '.tga']).toEqual(tga);
      expect(out[be + y + '.png']).toBeUndefined();
      expect(out[be + x + '.tga']).toBeUndefined();
      expect(out['subpacks/hi/' + be + y + '.png']).toEqual(alt);
      expect(out[be + y + '_normal.png']).toEqual(png);
      expect(parseJsonc(strFromU8(out[be + y + '.texture_set.json']))).toEqual({
        'minecraft:texture_set': { ...set, color: final, normal: final + '_normal' },
      });
      expect(parseJsonc(strFromU8(out['textures/textures_list.json']))).toEqual([be + y, be + y + '_normal.png', 'textures/items/apple']);
    }
  }
});

it('preserves Bedrock descriptors, dependencies and invalid texture sets instead of detaching them', async () => {
  for (const custom of [
    { 'entity/decor.entity.json': json({ 'minecraft:client_entity': {
      description: { identifier: 'demo:bird', textures: { default: be + 'chicken' } },
    } }) },
    { [be + 'chicken.texture_set.json']: strToU8('{bad') },
    { [be + 'chicken.texture_set.json']: json({ 'minecraft:texture_set': { color: 'chicken', normal: 'custom' } }),
      [be + 'custom.png']: png },
  ]) {
    const files: Record<string, Uint8Array> = { [be + 'chicken.png']: alt, ...custom };
    const { out, report } = await run('be', '1.21.50', '1.26.70', files);
    for (const [name, bytes] of Object.entries(files)) expect(out[name]).toEqual(bytes);
    expect(report.details.find(d => d.filename === be + 'chicken.png')?.warning).toBe(true);
  }
});

it('reports the ambiguous pre-profession zombie villager without replacing the second skin', async () => {
  const old = je + 'entity/zombie/zombie_villager.png';
  const current = je + 'entity/zombie_villager/zombie_villager.png';
  for (const { id } of JAVA_VERSIONS.filter(v => v.packFormat >= 2 && v.packFormat <= 6)) {
    const { out, report } = await run('je', '1.8.0', id, { [old]: png, [current]: alt }, true);
    expect(out[old]).toEqual(png);
    expect(out[current]).toEqual(alt);
    expect(report.details.find(d => d.filename === old)?.warning).toBe(true);
  }
});

it('keeps the original sign with a warning across the Java 26.2 block model change', async () => {
  for (const [from, to, stem] of [
    ['1.12.2', '26.2.0', 'entity/sign'], ['26.1.0', '26.2.0', 'entity/signs/oak'],
    ['26.2.0', '26.1.0', 'block/oak_sign'],
  ]) {
    const path = je + stem + '.png';
    const { out, report } = await run('je', from, to, { [path]: png });
    expect(out[path]).toEqual(png);
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
});

const cube = be + 'slime/magmacube';
const modernCube = cube + '_v2';
const javaCube = je + 'entity/slime/magmacube';

// Independent probes on every face of each slice and the core. Old slices
// share top/bottom texels but the 64x64 layout can store separate values.
for (const edition of ['be', 'je'] as const) it.each([1, 2, 3, 4, 8, 16])(
  'preserves all 54 ' + edition + ' magma cube faces at %dx', async scale => {
  const w = 64 * scale;
  const pixels = new Uint8Array(w * w * 2);
  for (let y = 0; y < w / 2; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    pixels[i] = x;
    pixels[i + 1] = y;
    pixels[i + 2] = (x >> 8) + 10 * (y >> 8);
    pixels[i + 3] = x * 7 + y * 17;
  }
  const java = edition === 'je';
  const color = (java ? encodeRgbaToPngSync : encodeRgbaToTgaSync)(w, w / 2, pixels);
  pixels[8 * scale * 4] ^= 127;
  const map = encodeRgbaToPngSync(w, w / 2, pixels);
  const start = java ? javaCube : cube;
  const [base, pbr] = java ? ['.png', '_n.png'] : ['.tga', '_mers.png'];
  const from = { [start + base]: color, [start + pbr]: map };
  const prior = java ? '1.21.2' : '1.21.0';
  const next = java ? '1.21.4' : scale % 2 ? '1.21.50' : '1.26.70';
  const dest = java ? javaCube : next === '1.21.50' ? cube : modernCube;
  const result = await run(edition, prior, next, from, java, true);
  expect(result.out[dest + base]).toBeDefined();
  const back = await run(edition, next, prior, {
    [dest + base]: result.out[dest + base], [dest + pbr]: result.out[dest + pbr],
  }, true, false, true);
  for (const suffix of [base, pbr]) {
    const decode = suffix === '.tga' ? decodeTgaToRgba : decodePngToRgbaSync;
    const modern = decode(result.out[dest + suffix])!;
    const old = decode(back.out[start + suffix])!;
    expect([modern.width, modern.height, old.width, old.height]).toEqual([w, w, w, w / 2]);
    const source = new Uint32Array(decode(from[start + suffix])!.rgba.buffer);
    const a = new Uint32Array(modern.rgba.buffer);
    const b = new Uint32Array(old.rgba.buffer);
    for (let k = 0; k < 9; k++) {
      const [x, y] = [[0, 0], [0, 1], [24, 10], [24, 19], [0, 4], [0, 5], [0, 6], [0, 7], [0, 16]][k];
      const [u, v] = k === 8 ? [24, 40] : [k < 4 ? 0 : 32, 9 * (k % 4)];
      const size = k === 8 ? 4 : 8;
      for (const [col, row, width, height] of [
        [size, 0, size, size], [2 * size, 0, size, size],
        ...[0, 1, 2, 3].map(i => [size * i, size, size, k === 8 ? 4 : 1]),
      ]) {
        let equal = true;
        for (let dy = row * scale; dy < (row + height) * scale; dy++) {
          for (let dx = col * scale; dx < (col + width) * scale; dx++) {
            const i = (y * scale + dy) * w + x * scale + dx;
            const j = (v * scale + dy) * w + u * scale + dx;
            if (a[j] !== source[i] || b[i] !== source[i]) equal = false;
          }
        }
        expect(equal).toBe(true);
      }
    }
  }
});

it.each([true, false])('checks every Java pair crossing the 1.21.4 magma boundary, upgrade=%s', async upgrade => {
  const old = JAVA_VERSIONS.filter(v => v.packFormat < 46);
  const modern = JAVA_VERSIONS.filter(v => v.packFormat >= 46);
  const path = javaCube + '.png';
  const pixels = new Uint8Array(64 * (upgrade ? 32 : 64) * 4);
  const core = (x: number, y: number) => (64 * y + x) * 4;
  const before = core(4, 16), after = core(28, 40);
  pixels.set([77, 81, 112, 191], upgrade ? before : after);
  const files = { [path]: encodeRgbaToPngSync(64, upgrade ? 32 : 64, pixels) };
  for (const source of upgrade ? old : modern) for (const target of upgrade ? modern : old) {
    const { out } = await run('je', source.id, target.id, files, true);
    const image = decodePngToRgbaSync(out[path])!;
    const start = upgrade ? after : before;
    expect([image.height, ...image.rgba.slice(start, start + 4)], source.id + ' → ' + target.id)
      .toEqual([upgrade ? 64 : 32, 77, 81, 112, 191]);
  }
});

it('keeps Java magma sheets and maps together when the UV change is unsafe or disabled', async () => {
  const bytes = new Uint8Array(64 * 64 * 4).fill(255);
  const solid = encodeRgbaToPngSync(64, 64, bytes);
  bytes[(9 * 64 + 8) * 4] = 41;
  const conflict = encodeRgbaToPngSync(64, 64, bytes);
  const color = javaCube + '.png', spec = javaCube + '_s.png';
  const cases: [boolean | null, Record<string, Uint8Array>][] = [
    [false, {}], [null, {}], [true, { [spec]: conflict }], [true, { [color]: conflict }],
    [true, { [spec]: png }], [true, { [color + '.mcmeta']: json({ animation: {} }) }],
    [true, { 'assets/minecraft/optifine/cem/magma_cube.jem': json({ textureSize: [64, 64] }) }],
    [true, { 'assets/minecraft/mcpatcher/cem/other.jem': json({ texture: 'minecraft:entity/slime/magmacube.png' }) }],
  ];
  for (const [model, extra] of cases) {
    const files = { [color]: solid, [spec]: solid, ...extra };
    const { out, report } = await run('je', '1.21.4', '1.21.2', files, model, true, true);
    for (const [path, bytes] of Object.entries(files)) {
      expect(out[path]).toEqual(bytes);
      expect(report.details.find(d => d.filename === path)?.warning, path).toBe(true);
    }
  }
});

it('keeps conflicting, invalid or custom magma cube families intact and warns', async () => {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  const solid = encodeRgbaToPngSync(64, 64, pixels);
  // Cube zero at 8,1 and cube one at 8,9 both sample old 8,1.
  pixels[(9 * 64 + 8) * 4] = 41;
  const conflict = encodeRgbaToPngSync(64, 64, pixels);
  const variants: Record<string, Uint8Array>[] = [
    { [modernCube + '_mer.png']: conflict },
    { [modernCube + '.tga']: tga.slice(0, 16) },
    { 'models/entity/magma_cube_v2.geo.json': json({ 'minecraft:geometry': [] }) },
    { [modernCube + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'magmacube_v2', normal: 'custom_map' } }) },
  ];
  for (const extra of variants) {
    const files = { [modernCube + '.png']: solid, ...extra };
    const { out, report } = await run('be', '1.26.60', '1.21.0', files);
    for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
    expect(out[cube + '.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === modernCube + '.png')?.warning).toBe(true);
  }
});

it('does not leave another material referencing a moved or discarded texture', async () => {
  for (const normal of ['polarbear_normal', 'textures/entity/polarbear_normal.png']) {
    const files = {
      [be + 'polarbear.png']: png,
      [be + 'polarbear_normal.png']: alt,
      [be + 'other.texture_set.json']: json({ 'minecraft:texture_set': { color: 'other', normal } }),
    };
    const { out, report } = await run('be', '1.21.50', '1.26.70', files);
    expect(out[be + 'polarbear_normal.png']).toEqual(alt);
    expect(report.details.find(d => d.filename === be + 'polarbear.png')?.warning).toBe(true);
  }
});

it('protects the original image size for a custom CEM pig without an explicit texture', async () => {
  const path = je + 'entity/pig/pig.png';
  const color = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(81));
  const { out, report } = await run('je', '1.21.4', '1.21.5', {
    [path]: color, 'assets/minecraft/optifine/cem/pig.jem': json({ textureSize: [64, 32] }),
  });
  expect(out[path]).toEqual(color);
  expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
});

it.each([
  ['1.21.2', '1.21.4', 'wolf_body', 'armadillo_scute'],
  ['1.21.2', '26.4.0', 'llama_body', 'black'],
  ['1.21.2', '1.21.11', 'horse_body', 'leather'],
])('moves the equipment model folder in %s ↔ %s without rewriting %s', async (old, modern, layer, texture) => {
  const a = 'assets/minecraft/models/equipment/' + texture + '.json';
  const b = 'assets/minecraft/equipment/' + texture + '.json';
  const model = strToU8('\uFEFF{"layers":{"' + layer + '":[{"texture":"minecraft:' + texture + '"}]}}');
  for (const [src, dst, active, alternate] of [[old, modern, a, b], [modern, old, b, a]]) {
    for (const enabled of [false, true]) {
      const files = {
        [active]: model,
        [alternate]: json({ layers: { [layer]: [{ texture: 'demo:stale' }] } }),
        [je + 'entity/equipment/' + layer + '/' + texture + '.png']: png,
        'assets/minecraft/models/item/test.json': json({ parent: 'item/generated' }),
      };
      const { out, report } = await run('je', src, dst, files, enabled, !enabled, enabled);
      expect(out[alternate]).toEqual(model);
      expect(out[active]).toBeUndefined();
      expect(out['assets/minecraft/models/item/test.json']).toEqual(files['assets/minecraft/models/item/test.json']);
      expect(report.details.find(d => d.filename === alternate)).toMatchObject({ status: 'skipped', warning: true });
    }
  }
});

it.each([
  ['1.21.2', '1.21.0', 'llama_body'],
  ['1.21.5', '1.21.4', 'pig_saddle'],
  ['1.21.6', '1.21.5', 'happy_ghast_body'],
  ['1.21.11', '1.21.9', 'nautilus_body'],
  ['26.1.0', '1.21.11', 'humanoid_baby'],
])('does not claim a missing equipment layer is supported in %s → %s', async (source, target, layer) => {
  const path = 'assets/minecraft/' + (source === '1.21.2' ? 'models/' : '') + 'equipment/test.json';
  const input = json({ layers: { [layer]: [{ texture: 'minecraft:leather' }] } });
  const { out, report } = await run('je', source, target, { [path]: input });
  expect(out[path]).toEqual(input);
  expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
});

it('does not overwrite a valid destination model when the active equipment definition is invalid', async () => {
  const active = 'assets/demo/models/equipment/custom.json';
  const other = 'assets/demo/equipment/custom.json';
  for (const invalid of [strToU8('{'), json({ layers: {} }), json({ layers: { wolf_body: [null] } })]) {
    const files = { [active]: invalid, [other]: json({ layers: { wolf_body: [{ texture: 'demo:coat' }] } }) };
    const { out, report } = await run('je', '1.21.2', '1.21.4', files);
    for (const [path, data] of Object.entries(files)) expect(out[path]).toEqual(data);
    expect(report.details.find(d => d.filename === active)?.warning).toBe(true);
  }
});

it.each([
  ['1.21.50', '1.26.70', 'cat/blackcat'],
  ['1.26.70', '1.21.50', 'ghast/ghast_shooting'],
  ['1.21.0', '1.16.0', 'strider/strider'],
  ['1.20.0', '1.14.0', 'bee/bee'],
  ['1.21.50', '1.19.0', 'npc/npc_Agriculture_10'],
  ['1.26.60', '1.18.0', 'npc/npc_apiary_1'],
  ['1.26.70', '1.20.0', 'iron_golem/cracked_high'],
  ['1.21.0', '1.12.0', 'horse2/horse_black'],
  ['1.21.50', '1.26.71', 'chicken'],
])('flags missing or uncertain Bedrock references across %s → %s for %s', async (source, target, name) => {
  const path = be + name + '.png';
  const { report } = await run('be', source, target, { [path]: png });
  expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
});

it.each(['', 'subpacks/hi/'])('updates only actual files in %stextures_list and removes stale aliases', async prefix => {
  const a = be + 'chicken';
  const b = be + 'chicken/chicken';
  const list = prefix + 'textures/textures_list.json';
  const files = {
    [prefix + a + '.tga']: tga,
    [prefix + a + '_normal.png']: png,
    [prefix + b + '.png']: alt,
    [prefix + b + '_mer.png']: alt,
    [list]: json([a, b, b + '.png', a + '.tga', b + '_mer', b + '_mer.png', a + '_normal', a + '_normal.png',
      a + '_heightmap', 'textures/items/apple', 'textures/items/apple']),
  };
  for (const reverse of [false, true]) {
    const { out } = await run('be', '1.21.50', '1.26.70', files, true, false, reverse);
    expect(parseJsonc(strFromU8(out[list]))).toEqual([b, b + '.tga', b + '_normal', b + '_normal.png',
      a + '_heightmap', 'textures/items/apple', 'textures/items/apple']);
    expect(out[prefix + b + '.tga']).toEqual(tga);
    expect(out[prefix + b + '.png']).toBeUndefined();
    expect(out[prefix + b + '_mer.png']).toBeUndefined();
  }
});

it('keeps both Bedrock aliases when only the old name has an incomplete controller', async () => {
  const files = { [be + 'polarbear.png']: png, [be + 'polar_bear.png']: alt };
  for (const reverse of [false, true]) {
    const { out, report } = await run('be', '1.26.70', '1.20.0', files, true, true, reverse);
    for (const [name, data] of Object.entries(files)) {
      expect(out[name]).toEqual(data);
      expect(report.details.find(d => d.filename === name)?.warning).toBe(true);
    }
  }
});

it('preserves invalid texture sets and inconsistent magma cube scales as a unit', async () => {
  const image = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(99));
  for (const extra of [
    { [cube + '.texture_set.json']: json({ 'minecraft:texture_set': {} }) },
    { [cube + '_normal.png']: encodeRgbaToPngSync(128, 64, new Uint8Array(128 * 64 * 4)) },
    { [cube + '_heightmap.png']: image.slice(0, 40) },
  ]) {
    const files = { [cube + '.png']: image, ...extra };
    const { out, report } = await run('be', '1.21.0', '1.26.70', files);
    for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
    expect(report.details.find(d => d.filename === cube + '.png')?.warning).toBe(true);
  }
});

it.each([
  ['1.16.0', false, true], ['1.17.0', false, false], ['1.21.0', true, true], ['1.21.50', true, false],
] as const)('flags unsupported material layers on target Bedrock %s', async (target, mers, warn) => {
  const key = mers ? 'metalness_emissive_roughness_subsurface' : 'metalness_emissive_roughness';
  const path = be + 'zombie/zombie.texture_set.json';
  const set = json({ 'minecraft:texture_set': { color: 'zombie', [key]: 'zombie_mer' } });
  const { out, report } = await run('be', '1.26.70', target, { [path]: set, [be + 'zombie/zombie.png']: png });
  expect(out[path]).toEqual(set);
  expect(Boolean(report.details.find(d => d.filename === path)?.warning)).toBe(warn);
});

it('exercises every selectable same-edition pair through the ZIP converter', async () => {
  for (const edition of ['je', 'be'] as const) {
    const java = edition === 'je';
    const versions = java ? JAVA_VERSIONS : BEDROCK_VERSIONS;
    const chicken = (v: typeof versions[number]) => {
      if ('packFormat' in v) return je + 'entity/' + (v.packFormat >= 84 ? 'chicken/chicken_temperate'
        : v.packFormat >= 55 ? 'chicken/temperate_chicken' : 'chicken') + '.png';
      return be + (v.minEngineVersion[1] >= 26 ? 'chicken/chicken' : 'chicken') + '.png';
    };
    for (const source of versions) for (const target of versions) {
      const path = chicken(source);
      const { out, report, input } = await run(edition, source.id, target.id, { [path]: png });
      const nearby = !java && [source.id, target.id].some(id => id === '1.17.0' || id === '1.26.71');
      const dest = nearby ? path : chicken(target);
      const label = edition + ' ' + source.id + ' → ' + target.id;
      expect(out[dest], label).toEqual(png);
      if (dest !== path) expect(out[path], label).toBeUndefined();
      if (nearby && path !== chicken(target)) expect(report.details.find(d => d.filename === path)?.warning, label).toBe(true);
      const meta = java ? 'pack.mcmeta' : 'manifest.json';
      const data = JSON.parse(strFromU8(out[meta]));
      if ('packFormat' in target) expect(data.pack.pack_format, label).toBe(target.packFormat);
      else expect(data.header.min_engine_version, label).toEqual(target.minEngineVersion);
      if (source === target) expect(out[meta], label).toEqual(input[meta]);
    }
  }
}, 30000);

const oldGeo = 'models/entity/magma_cube.geo.json';
const newGeo = 'models/entity/magma_cube_v2.geo.json';
const oldId = 'geometry.lavaslime';
const newId = 'geometry.magma_cube_v2';
const probeGeometry = (id: string, height = 64) => json({
  format_version: '1.8.0',
  [id]: { texturewidth: 64, textureheight: height, bones: [
    { name: 'bodyCube_0', pivot: [0, 1, 0], cubes: [{ origin: [0, 1, 2], size: [2, 3, 4], uv: [4, 4] }] },
  ] },
});

it.each(['1.26.50', '1.26.60', '1.26.70'])('moves the isolated 64×64 magma model and texture across 1.21.50 ↔ %s', async version => {
  for (const reverse of [true, false]) {
    for (const [src, dst, a, b, id, next, x, y] of [
      ['1.21.50', version, oldGeo, newGeo, oldId, newId, cube, modernCube],
      [version, '1.21.50', newGeo, oldGeo, newId, oldId, modernCube, cube],
    ]) {
      const files = { [a]: probeGeometry(id), [x + '.tga']: tga };
      const { out, report } = await run('be', src, dst, files, true, !reverse, reverse);
      expect(out[b]).toEqual(probeGeometry(next));
      expect(out[a]).toBeUndefined();
      expect(out[y + '.tga']).toEqual(tga);
      expect(out[x + '.tga']).toBeUndefined();
      expect(report.details.find(d => d.filename === a)?.warning).toBeFalsy();
    }
  }
});

it('preserves the magma override and texture together for a dependency, collision or ambiguous source', async () => {
  const variants: Record<string, Uint8Array>[] = [
    { [newGeo]: probeGeometry(newId) },
    { 'entity/demo.entity.json': json({ 'minecraft:client_entity': {
      description: { identifier: 'demo:custom', geometry: { default: oldId } },
    } }) },
    { 'models/entity/ring.geo.json': json({ ['geometry.demo:' + oldId]: { bones: [] } }) },
    { 'models/shared.json': json({ ['geometry.demo:' + oldId]: { bones: [] } }) },
    { [oldGeo]: probeGeometry(oldId, 32) },
    { [oldGeo]: json({ ...JSON.parse(strFromU8(probeGeometry(oldId))), 'geometry.other': {} }) },
    { [oldGeo]: strToU8('{') },
    { [cube + '.texture_set.json']: strToU8('{') },
  ];
  for (const extra of variants) {
    const files = { [oldGeo]: probeGeometry(oldId), [cube + '.tga']: tga, ...extra };
    const { out, report } = await run('be', '1.21.50', '1.26.70', files, true, true);
    for (const [path, data] of Object.entries(files)) expect(out[path]).toEqual(data);
    expect(report.details.find(d => d.filename === oldGeo)?.warning).toBe(true);
    expect(report.details.find(d => d.filename === cube + '.tga')?.warning).toBe(true);
  }
});

it('does not remap magma UVs under a custom geometry identifier in a nonstandard file', async () => {
  const input = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(28));
  const files = { 'models/entity/custom.geo.json': probeGeometry(oldId, 32), [cube + '.png']: input };
  const { out, report } = await run('be', '1.21.0', '1.21.50', files);
  for (const [path, data] of Object.entries(files)) expect(out[path]).toEqual(data);
  expect(report.details.find(d => d.filename === cube + '.png')?.warning).toBe(true);
});

it.each([false, null])('does not edit a custom geometry ID unless model Beta is explicitly enabled (%s)', async model => {
  const files = { [oldGeo]: probeGeometry(oldId), [cube + '.png']: png, [cube + '_normal.png']: alt };
  const { out, report } = await run('be', '1.21.50', '1.26.70', files, model, true);
  for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
  expect(report.details.find(d => d.filename === oldGeo)?.warning).toBe(true);
});

it('keeps a referenced, nonstandard model in its original namespace even if its identifier is escaped', async () => {
  const files = {
    [oldGeo]: probeGeometry(oldId), [cube + '.png']: png,
    'entity/demo.entity.json': strToU8('{"minecraft:client_entity":{"description":{"geometry":{"default":"geometry.\\u006cavaslime"}}}}'),
  };
  const { out } = await run('be', '1.21.50', '1.26.70', files, true);
  for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
});
