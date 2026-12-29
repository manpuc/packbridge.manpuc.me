import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { parseJsonc } from './metadata';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeGrayscaleToPngSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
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
  ['1.13.0', '1.14.0', 'entity/cow/mooshroom', 'entity/cow/red_mooshroom'],
  ['1.21.11', '26.1.0', 'entity/enchanting_table_book', 'entity/enchantment/enchanting_table_book'],
  ['1.21.11', '26.1.0', 'entity/projectiles/spectral_arrow', 'entity/projectiles/arrow_spectral'],
  ['1.21.11', '26.1.0', 'entity/projectiles/tipped_arrow', 'entity/projectiles/arrow_tipped'],
  ['1.21.11', '26.1.0', 'entity/banner_base', 'entity/banner/banner_base'],
  ['1.21.11', '26.1.0', 'entity/beacon_beam', 'entity/beacon/beacon_beam'],
  ['1.21.11', '26.1.0', 'entity/end_gateway_beam', 'entity/end_portal/end_gateway_beam'],
  ['1.21.11', '26.1.0', 'entity/end_portal', 'entity/end_portal/end_portal'],
  ['1.21.11', '26.1.0', 'entity/experience_orb', 'entity/experience/experience_orb'],
  ['1.21.11', '26.1.0', 'entity/lead_knot', 'entity/lead_knot/lead_knot'],
  ['1.21.11', '26.1.0', 'entity/minecart', 'entity/minecart/minecart'],
  ['1.21.11', '26.1.0', 'entity/trident', 'entity/trident/trident'],
  ['1.21.11', '26.1.0', 'entity/trident_riptide', 'entity/trident/trident_riptide'],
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

it('keeps post-Aquatic trident roles outside pre-Aquatic assets and leaves custom namespaces alone', async () => {
  const custom = 'assets/example/textures/entity/trident.png';
  const files = { [je + 'entity/trident/trident.png']: png, [je + 'entity/trident/trident_n.png']: alt,
    [je + 'entity/trident/trident_riptide.png']: alt, [je + 'item/trident.png']: png, [custom]: alt };
  const { out, report } = await run('je', '26.4.0', '1.12.2', files, true, true);
  expect(out[custom]).toEqual(alt);
  for (const [path, bytes] of Object.entries(files)) {
    if (path === custom) continue;
    const detail = report.details.find(d => d.filename === path)!;
    expect(detail).toMatchObject({ status: 'skipped', warning: true });
    expect(detail.reason).toContain('1.13');
    expect(out[detail.outputPath!]).toEqual(bytes);
  }
  expect(Object.keys(out).some(p => p.startsWith(je) && p.includes('trident'))).toBe(false);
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

const pale = be + 'wolf/wolf';
function wolfSheets(scale = 1) {
  const width = 64 * scale, height = 32 * scale;
  const skin = new Uint8Array(width * height * 4);
  const old = new Uint8Array(skin.length), modern = new Uint8Array(skin.length);
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = Math.floor(i / width);
    const covered = x < 51 * scale && y < 30 * scale && (x + y) % 19 !== 0;
    const collar = covered && x >= 28 * scale && x < 36 * scale && y < scale;
    skin.set([7, x, y, covered ? 255 : 0], 4 * i);
    old.set([83, x, y, collar ? 255 : 0], 4 * i);
    modern.set([83, x, y, collar ? 255 : covered ? 4 : 0], 4 * i);
  }
  return { skin: encodeRgbaToPngSync(width, height, skin), old: encodeRgbaToTgaSync(width, height, old),
    modern: encodeRgbaToTgaSync(width, height, modern) };
}

it.each([1, 2, 3, 4, 8, 16])('moves only covered pale wolf fur between alpha 0 and 4 at %ix', async scale => {
  const { skin, old, modern } = wolfSheets(scale);
  for (const up of [true, false]) {
    const prefix = up ? '' : 'subpacks/hi/';
    const stem = prefix + pale + '_tame';
    const path = stem + '.tga';
    const files = {
      [prefix + pale + '.png']: skin, [path]: up ? old : modern,
      [stem + '_normal.png']: skin, [stem + '_mer.tga']: tga,
      [stem + '.texture_set.json']: json({ 'minecraft:texture_set': {
        color: 'wolf_tame', normal: 'wolf_tame_normal', metalness_emissive_roughness: 'wolf_tame_mer',
      } }),
      [prefix + pale + '_angry.png']: png, [prefix + pale + '_ashen_tame.tga']: alt,
      [prefix + pale + '_tame_baby.tga']: tga,
    };
    const { out, report } = await run('be', up ? '1.20.50' : '1.26.70', up ? '1.20.80' : '1.20.0', files, true, up, !up);
    for (const [name, original] of Object.entries(files)) {
      expect(Buffer.from(out[name]).equals(name === path ? (up ? modern : old) : original), name).toBe(true);
    }
    expect(report.details.filter(d => d.filename === path)).toEqual([{ filename: path, status: 'converted', outputPath: path }]);
  }
});

it.each(['1.20.40', '1.20.60'])('applies the wolf mask check before the next selectable release (%s)', async min => {
  const { skin, old, modern } = wolfSheets();
  const path = pale + '_tame.tga';
  const files = {
    'manifest.json': json({ format_version: 2, header: { min_engine_version: min.split('.').map(Number) }, modules: [{ type: 'resources' }] }),
    [pale + '.png']: skin, [path]: old,
  };
  const auto = await run('be', min, '1.20.80', files, true);
  expect(Buffer.from(auto.out[path]).equals(modern)).toBe(true);
  expect(auto.report.inputWarnings).toContain('warnUnlistedBedrock');
  const current = { ...files, [path]: modern };
  const uncertain = await run('be', min, '1.20.80', current, true);
  expect(Buffer.from(uncertain.out[path]).equals(modern)).toBe(true);
  expect(uncertain.report.details.find(d => d.filename === path)?.warning).toBe(true);
  const manual = await run('be', '1.20.80', '1.20.80', current, true);
  expect(Buffer.from(manual.out[path]).equals(modern)).toBe(true);
  expect(manual.out['manifest.json']).toEqual(files['manifest.json']);
  expect(manual.report.inputWarnings).toBeUndefined();
});

it('preserves ambiguous wolf masks, alternate materials, custom geometries and disabled model Beta', async () => {
  const { skin, old, modern } = wolfSheets();
  const path = pale + '_tame.tga';
  const partial = old.slice();
  partial[21] = 63;
  const paired = { [pale + '.png']: skin, [path]: old };
  const cases: Record<string, Uint8Array>[] = [
    { [path]: old }, { ...paired, [path]: partial }, { ...paired, [path]: modern }, { ...paired, [pale + '.png']: alt },
    { ...paired, [pale + '_tame.texture_set.json']: json({ 'minecraft:texture_set': { color: 'other' } }) },
    { ...paired, 'models/entity/custom.geo.json': json({ 'geometry.wolf': { bones: [] } }) },
    { ...paired, 'render_controllers/foo.json': json({ render_controllers: { 'controller.render.wolf.v2': {} } }) },
    { ...paired, 'entity/foo.entity.json': json({ 'minecraft:client_entity': { description: { identifier: 'minecraft:wolf' } } }) },
  ];
  for (const files of cases) {
    const { out, report } = await run('be', '1.20.50', '1.20.80', files, true);
    expect(out[path]).toEqual(files[path]);
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
  for (const model of [true, false, null]) {
    const target = model ? '1.26.71' : '1.20.80';
    const { out, report } = await run('be', '1.20.50', target, paired, model);
    expect(out[path]).toEqual(old);
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
});

it('isolates subpack materials and honors a wolf entity override even without a namespace', async () => {
  const { skin, old, modern } = wolfSheets();
  const path = pale + '_tame.tga';
  const files = { [pale + '.png']: skin, [path]: old };
  for (const name of ['entity/wolf.entity.json', 'entity/alternate.entity.json']) {
    const def = { 'minecraft:client_entity': { description: name.includes('wolf') ? {} : { identifier: 'wolf' } } };
    const { out, report } = await run('be', '1.20.50', '1.20.80', { ...files, [name]: json(def) }, true);
    expect(out[path]).toEqual(old);
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
  const sub = 'subpacks/alternate/';
  const { out, report } = await run('be', '1.20.50', '1.20.80', {
    ...files, [sub + pale + '.png']: skin, [sub + path]: old,
    [sub + pale + '_tame.texture_set.json']: json({ 'minecraft:texture_set': { color: 'different' } }),
  }, true);
  expect(out[path]).toEqual(modern);
  expect(out[sub + path]).toEqual(old);
  expect(report.details.find(d => d.filename === sub + path)?.warning).toBe(true);
});

it('keeps unused names, warns on mismatched wolf materials and does not rewrite PNG as a TGA', async () => {
  const { skin, old, modern } = wolfSheets();
  const path = pale + '_tame';
  const files = { [pale + '.png']: skin, [path + '.tga']: old, [path + '.png']: png };
  for (const extra of [
    { 'models/entity/wild.geo.json': strToU8('{"geometry.wol\\u0066":{}}') },
    { [path + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'wolf_tame.png' } }) },
  ]) {
    const { out, report } = await run('be', '1.20.50', '1.20.80', { ...files, ...extra }, true);
    expect(out[path + '.tga']).toEqual(old);
    expect(report.details.find(d => d.filename === path + '.tga')?.warning).toBe(true);
  }
  for (const reverse of [true, false]) {
    const { out, report } = await run('be', '1.20.50', '1.20.80', files, true, true, reverse);
    expect(out[path + '.tga']).toEqual(modern);
    expect(out[path + '.png']).toEqual(png);
    expect(report.details.find(d => d.filename === path + '.png')?.warning).toBe(true);
  }
});

it('isolates a third mooshroom name and its companions from the 1.14 change', async () => {
  const cow = je + 'entity/cow/';
  const files = { [cow + 'mooshroom.png']: png, [cow + 'mooshroom_red.png']: alt,
    [cow + 'mooshroom_red_n.png']: png, [cow + 'cow.png']: alt };
  const { out, report } = await run('je', '1.13.0', '1.14.0', files, true);
  expect(out[cow + 'red_mooshroom.png']).toEqual(png);
  for (const key of ['mooshroom_red.png', 'mooshroom_red_n.png', 'cow.png']) expect(out[cow + key]).toEqual(files[cow + key]);
  expect(report.details.find(d => d.filename === cow + 'mooshroom_red.png')?.warning).toBe(true);
});

it('uses the active Java equipment binding on downgrade and preserves uncertain layers', async () => {
  const dir = 'assets/minecraft/models/equipment/';
  const iron = je + 'entity/equipment/humanoid/iron', leg = je + 'entity/equipment/humanoid_leggings/iron';
  const custom = iron.replace('minecraft', 'demo') + '_plate';
  const old = je + 'models/armor/iron_layer_';
  const skin = wolfSheets().skin;
  const files = {
    [dir + 'iron.json']: json({ layers: { humanoid: [{ texture: 'demo:iron_plate' }],
      humanoid_leggings: [{ texture: 'iron' }], horse_body: [{ texture: 'iron' }] } }),
    [iron + '.png']: png, [leg + '.png']: alt, [custom + '.png']: skin, [custom + '_n.png']: skin,
  };
  const { out, report } = await run('je', '1.21.2', '1.21.0', files, true);
  expect(out[old + '1.png']).toEqual(skin);
  expect(out[old + '1_n.png']).toEqual(skin);
  expect(out[old + '2.png']).toEqual(alt);
  expect(out[iron + '.png']).toEqual(png);
  expect(report.details.find(d => d.filename === iron + '.png')?.warning).toBe(true);
});

it('leaves a custom mooshroom and the later raised muzzle intact', async () => {
  const skin = je + 'entity/cow/mooshroom.png';
  for (const target of ['1.14.0', '1.21.5', '26.4.0']) {
    const files: Record<string, Uint8Array> = { [skin]: png };
    if (target === '1.14.0') {
      files['assets/minecraft/optifine/cem/mooshroom.jem'] = json({ models: [] });
      files[je + 'entity/cow/red_mooshroom.png'] = alt;
    }
    const { out, report } = await run('je', '1.13.0', target, files, true);
    for (const [name, data] of Object.entries(files)) expect(out[name]).toEqual(data);
    expect(report.details.find(d => d.filename === skin)?.warning).toBe(true);
  }
});

const dragon = je + 'entity/enderdragon/dragon';
function wing(scale: number, back: 'empty' | 'same' | 'different', tag = 86) {
  const width = 256 * scale;
  const pixels = new Uint8Array(width * width * 4);
  for (let y = 88 * scale; y < 200 * scale; y++) {
    for (let x = 0; x < 56 * scale; x++) {
      const color = [tag, x, y, x % 7 ? 255 : 0];
      pixels.set(color, 4 * (y * width + x));
      if (back !== 'empty') pixels.set(back === 'same' ? color : [8, y, x, 255], 4 * (y * width + x + 56 * scale));
    }
  }
  pixels.set([1, 2, 3, 4], 4 * 200 * scale * width);
  return encodeRgbaToPngSync(width, width, pixels);
}

it.each([1, 3])('restores both dragon membranes without scaling or mirroring at %ix', async scale => {
  const src = wing(scale, 'empty'), map = wing(scale, 'empty', 213);
  const files = { [dragon + '.png']: src, [dragon + '_n.png']: map, [dragon + '_exploding.png']: src };
  const { out, report } = await run('je', '1.15.0', '1.14.0', files, true, true, true);
  for (const name of Object.keys(files)) {
    const expected = wing(scale, 'same', name.endsWith('_n.png') ? 213 : 86);
    expect(Buffer.from(out[name]).equals(expected), name).toBe(true);
    expect(report.details.filter(d => d.filename === name && d.status === 'converted')).toHaveLength(1);
  }
});

it('marks a reconstructed dragon death effect and preserves unused RGB and independent PBR data', async () => {
  const source = wing(1, 'empty');
  const bytes = decodePngToRgbaSync(source)!;
  const i = (88 * 256 + 56) * 4;
  bytes.rgba.set([255, 255, 255, 0], i);
  const effect = encodeRgbaToPngSync(256, 256, bytes.rgba);
  bytes.rgba.set([21, 42, 87, 0], i);
  const material = encodeRgbaToPngSync(256, 256, bytes.rgba);
  const death = dragon + '_exploding.png', eyes = dragon + '_eyes.png';
  const input = { [death]: effect, [dragon + '.png']: source, [dragon + '_s.png']: material, [eyes]: material };
  const { out, report } = await run('je', '1.15.0', '1.14.0', input, true, true);
  expect(out[death]).toEqual(wing(1, 'same'));
  expect(report.details.find(d => d.filename === death && d.warning)?.reason).toMatch(/death/i);
  for (const p of [dragon + '.png', dragon + '_s.png', eyes]) {
    expect(out[p]).toEqual(input[p]);
    expect(report.details.find(d => d.filename === p)?.warning).toBe(true);
  }
});

it('retains distinct dragon undersides, unsafe material maps and custom wings with a warning', async () => {
  const path = dragon + '.png', different = wing(1, 'different'), one = wing(1, 'empty');
  for (const up of [true, false]) {
    const { out, report } = await run('je', up ? '1.14.0' : '1.15.0', up ? '1.15.0' : '1.14.0', { [path]: different }, true);
    expect(out[path]).toEqual(different);
    expect(report.details.find(d => d.filename === path && d.warning)?.reason).toMatch(/wing/i);
  }
  for (const extra of [
    { [dragon + '_s.png']: different }, { [dragon + '_n.png']: png },
    { [path + '.mcmeta']: json({ animation: {} }) }, { 'assets/minecraft/optifine/cem/dragon.jem': json({}) },
  ]) {
    const { out, report } = await run('je', '1.15.0', '1.14.0', { [path]: one, ...extra }, true);
    expect(out[path]).toEqual(one);
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
});

const cube = be + 'slime/magmacube';
const modernCube = cube + '_v2';
const javaCube = je + 'entity/slime/magmacube';

it('uses the old magma layout in 1.21.40 even though stone already has a flat atlas key', async () => {
  const { skin } = wolfSheets();
  const path = cube + '.png';
  const { out, report } = await run('be', '1.21.40', '1.21.50', {
    'manifest.json': json({ format_version: 2, header: { min_engine_version: [1, 21, 40] }, modules: [{ type: 'resources' }] }),
    [path]: skin,
  }, true);
  const sheet = decodePngToRgbaSync(out[path])!;
  expect([sheet.width, sheet.height]).toEqual([64, 64]);
  expect(Array.from(sheet.rgba.slice(4 * (40 * 64 + 28), 4 * (40 * 64 + 29)))).toEqual([7, 4, 16, 255]);
  expect(report.inputWarnings).toContain('warnUnlistedBedrock');
});

it('does not choose between old and new magma sheets on the minimum alone', async () => {
  const old = cube + '.png', modern = modernCube + '.png';
  const files = {
    'manifest.json': json({ format_version: 2, header: { min_engine_version: [1, 21, 40] }, modules: [{ type: 'resources' }] }),
    [old]: wolfSheets().skin, [modern]: encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(77)),
  };
  for (const reversed of [false, true]) {
    const { out, report } = await run('be', '1.21.40', '1.26.70', files, true, false, reversed);
    for (const path of [old, modern]) {
      expect(Buffer.from(out[path]).equals(files[path])).toBe(true);
      expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
    }
  }
});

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

const legacyMobs = ['donkey', 'mule', 'horse_skeleton', 'horse_zombie',
  ...'black brown chestnut creamy darkbrown gray white'.split(' ').map(name => 'horse_' + name),
  ...'blackdots white whitedots whitefield'.split(' ').map(name => 'horse_markings_' + name)];
const active = je + 'entity/';
const horseSheet = active + 'horse/donkey.png';
const original = (path: string) => 'packbridge-originals/' + path.slice(active.length);
const activeStone = { [je + 'block/stone.png']: png };

it.each([true, false, null])('keeps incompatible 26.4 horse sheets out of the 1.12.2 renderer, model=%s', async enabled => {
  const sheet = encodeRgbaToPngSync(128, 128, new Uint8Array(128 * 128 * 4).fill(107));
  const files: Record<string, Uint8Array> = Object.fromEntries(
    legacyMobs.map(name => [active + 'horse/' + name + '.png', sheet]));
  files[active + 'horse/donkey_n.png'] = alt;
  files[active + 'horse/horse_zombie_s.png'] = png;
  files[horseSheet + '.mcmeta'] = json({ texture: { blur: false } });
  for (const reversed of [false, true]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', { ...files, ...activeStone }, enabled, reversed, reversed);
    expect(report.convertedCount).toBe(2);
    expect(report.skippedCount).toBe(Object.keys(files).length);
    expect(out[je + 'blocks/stone.png']).toEqual(png);
    for (const [key, bytes] of Object.entries(files)) {
      expect(out[key]).toBeUndefined();
      expect(out[original(key)]).toEqual(bytes);
      const rows = report.details.filter(d => d.filename === key);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ warning: true, status: 'skipped', outputPath: original(key) });
      expect(rows[0].reason).toMatch(/1\.12\.2.*horse/i);
    }
  }
});

it('does not advertise an archived-only pack as converted or overwrite a prior archive', async () => {
  const alone = await run('je', '26.4.0', '1.12.2', { [horseSheet]: png }, true);
  expect(alone.report).toMatchObject({ convertedCount: 0, zeroConversionReason: 'UNSUPPORTED_TARGET' });
  expect(Object.keys(alone.out)).toHaveLength(0);
  for (const reverse of [true, false]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', {
      ...activeStone, [horseSheet]: png, [original(horseSheet)]: alt,
    }, true, false, reverse);
    const stored = report.details.find(d => d.filename === horseSheet)!.outputPath!;
    expect(out[original(horseSheet)]).toEqual(alt);
    expect(stored).not.toBe(original(horseSheet));
    expect(out[stored]).toEqual(png);
  }
});

it('only emits representable Java magma families into the legacy slot and distinguishes overlapping colour', async () => {
  const full = new Uint8Array(64 * 64 * 4).fill(255);
  const base = encodeRgbaToPngSync(64, 64, full);
  full[(9 * 64 + 8) * 4] = 0;
  const conflict = encodeRgbaToPngSync(64, 64, full);
  const key = javaCube + '.png', normal = javaCube + '_n.png';
  for (const model of [true, false, null]) for (const reverse of [true, false]) {
    for (const [colour, map] of [[base, base], [conflict, base], [base, conflict]]) {
      const { out, report } = await run('je', '26.4.0', '1.12.2', {
        ...activeStone, [key]: colour, [normal]: map,
      }, model, true, reverse);
      if (model && colour === base && map === base) {
        expect(decodePngToRgbaSync(out[key])?.height).toBe(32);
        expect(decodePngToRgbaSync(out[normal])?.height).toBe(32);
        expect(out[original(key)]).toBeUndefined();
        continue;
      }
      expect(out[key]).toBeUndefined();
      expect(out[normal]).toBeUndefined();
      expect(out[original(key)]).toEqual(colour);
      expect(out[original(normal)]).toEqual(map);
      const d = report.details.find(d => d.filename === key)!;
      expect(d).toMatchObject({ warning: true, status: 'skipped' });
      expect(d.reason).toMatch(model ? /shared.*texel/i : /model Beta/i);
    }
  }
});

it('keeps CEM texture users, nonstandard names and matching UV generations untouched', async () => {
  const texture = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(222));
  const custom = {
    [horseSheet]: texture, [javaCube + '.png']: texture,
    'assets/minecraft/optifine/cem/donkey.jem': json({ textureSize: [64, 64] }),
    'assets/minecraft/optifine/cem/other.jem': json({ texture: 'minecraft:entity/slime/magmacube.png' }),
  };
  for (const enabled of [false, true]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', custom, enabled);
    for (const key of [horseSheet, javaCube + '.png']) {
      expect(out[key]).toEqual(texture);
      expect(report.details.find(d => d.filename === key)?.warning).toBe(true);
    }
  }
  for (const [source, target] of [['1.12.2', '1.12.2'], ['26.4.0', '26.4.0'], ['26.4.0', '1.21.4']]) {
    const { out } = await run('je', source, target, { [horseSheet]: texture, [javaCube + '.png']: texture }, true);
    expect(out[horseSheet]).toEqual(texture);
    expect(out[javaCube + '.png']).toEqual(texture);
  }
  const extra = active + 'horse/other.png';
  const { out } = await run('je', '26.4.0', '1.12.2', { [extra]: alt, ...activeStone }, true);
  expect(out[extra]).toEqual(alt);
});

it('protects a named sheet used as a custom item or block texture before legacy fallback', async () => {
  const key = javaCube + '.png';
  const files = {
    [horseSheet]: alt, [key]: png,
    'assets/minecraft/models/block/stone.json': json({ textures: { all: 'minecraft:entity/horse/donkey' } }),
    'assets/custom/models/item/frame.json': json({ textures: { layer0: 'entity/slime/magmacube' } }),
    ...activeStone,
  };
  for (const reversed of [false, true]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', files, true, false, reversed);
    for (const path of [horseSheet, key]) {
      expect(out[path]).toEqual(files[path]);
      expect(out[original(path)]).toBeUndefined();
      expect(report.details.find(d => d.filename === path)).toMatchObject({ warning: true, reason: expect.stringMatching(/custom/i) });
    }
  }
});

it.each([
  ['illager/vex', 'vex', 32, 10, 10, 4, 6],
  ['illager/vex_charging', 'vex', 32, 10, 10, 4, 6],
  ['villager/villager', 'villager', 64, 6, 44, 8, 18],
  ['zombie_villager/zombie_villager', 'zombie_villager', 64, 6, 44, 8, 18],
] as const)('does not mount a bare %s over a complete legacy skin', async (name, id, size, x, y, w, h) => {
  // Vex torso: 8x12 at 20,20 on the old 64 grid. Both coats: 8x18 at 6,44.
  const mask = new Uint8Array(size * size * 4).fill(255);
  for (let i = y; i < y + h; i++) for (let j = x; j < x + w; j++) mask[(i * size + j) * 4 + 3] = 0;
  const sheet = encodeRgbaToPngSync(size, size, mask);
  const skin = active + name + '.png';
  const companion = active + name + '_s.png';
  const oldSkin = active + 'villager/farmer.png';
  const maps = { [skin]: sheet, [companion]: alt, [oldSkin]: png, ...activeStone };
  for (const order of [true, false]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', maps, order, true, order);
    expect(out[skin]).toBeUndefined();
    expect(out[companion]).toBeUndefined();
    expect(out[original(skin)]).toEqual(sheet);
    expect(out[original(companion)]).toEqual(alt);
    expect(out[oldSkin]).toEqual(png);
    expect(report.details.find(d => d.filename === skin)).toMatchObject({
      status: 'skipped', warning: true, reason: expect.stringMatching(id === 'vex' ? /vex.*torso/i : /villager.*coat/i),
    });
    const customFiles = { ...maps, ['assets/minecraft/optifine/cem/' + id + '.jem']: json({ textureSize: [size, size] }) };
    const customResult = await run('je', '26.4.0', '1.12.2', customFiles, true, true, order);
    expect(customResult.out[skin]).toEqual(sheet);
    expect(customResult.out[companion]).toEqual(alt);
    expect(customResult.out[original(skin)]).toBeUndefined();
  }
});

// Coordinates are independent landmarks from the two horse nets. Use RGBA,
// including colour under zero alpha, to catch wrong faces and interpolation.
function horseMarker(n: number) {
  const w = n * 64;
  const pixels = new Uint8Array(w * w * 4);
  for (const [x, y, width, height] of [
    [0, 20, 26, 5], [7, 13, 12, 7], [0, 13, 6, 7], [1, 12, 4, 1],
    [19, 17, 6, 3], [20, 16, 4, 1], [0, 30, 18, 5], [5, 25, 8, 5],
    [0, 42, 22, 12], [7, 35, 8, 7], [0, 54, 64, 10], [22, 32, 20, 22],
    [48, 25, 16, 11], [52, 21, 8, 4], [42, 40, 14, 14], [46, 36, 6, 4],
    [56, 38, 8, 16], [58, 36, 4, 2],
  ]) {
    for (let j = n * y; j < (y + height) * n; j++) for (let i = n * x; i < (x + width) * n; i++) {
      pixels.set([i, j, (i + j) % 251, (i + j) % 4 * 85], (j * w + i) * 4);
    }
  }
  return encodeRgbaToPngSync(w, w, pixels);
}

it('projects the Java horse exterior and samples each exposed joint from the adjacent skin', async () => {
  const image = horseMarker(1);
  const { out, report } = await run('je', '26.4.0', '1.12.2', { [horseSheet]: image }, true);
  expect(report).toMatchObject({ convertedCount: 2, skippedCount: 0 });
  expect(report.details.find(d => d.filename === horseSheet)).toMatchObject({
    status: 'converted', outputPath: horseSheet, warning: true, reason: expect.stringMatching(/partial.*horse.*joint.*original/i),
  });
  expect(out[original(horseSheet)]).toEqual(image);
  const projected = decodePngToRgbaSync(out[horseSheet])!;
  expect([projected.width, projected.height]).toEqual([128, 128]);
  const pixel = (x: number, y: number) => [...projected.rgba.slice(4 * (128 * y + x), 4 * (128 * y + x + 1))];
  for (const [x, y, u, v] of [
    [7, 7, 7, 20], [11, 11, 12, 24], [0, 13, 0, 13], // face, long ear
    [30, 26, 5, 32], [29, 32, 5, 33], [32, 33, 8, 34], // upper and lower muzzle
    [24, 58, 22, 54], [33, 67, 31, 63], [0, 58, 0, 54], [23, 58, 21, 54],
    [8, 20, 7, 42], [62, 4, 58, 38], // neck, mane
    [64, 33, 52, 25], [48, 33, 55, 25], [44, 33, 59, 25], // right vs mirrored left
    [99, 46, 52, 31], [100, 57, 52, 35], [82, 57, 55, 35], [83, 29, 55, 21],
    [38, 14, 42, 48], [48, 14, 52, 43], [45, 7, 55, 48], [48, 7, 46, 48], // turned tail
    [47, 3, 46, 37], [41, 10, 51, 36],
    [34, 18, 17, 32], [29, 27, 17, 33], // opposing mouth edges
    [51, 29, 60, 30], [47, 41, 60, 30], [48, 51, 60, 34], // leg and exposed hoof rim
    [47, 14, 53, 43], [41, 14, 42, 45], // adjoining tail sections
  ]) expect(pixel(x, y), x + ',' + y).toEqual([u, v, (u + v) % 251, (u + v) % 4 * 85]);
  for (const [x, y] of [[47, 51], [80, 12], [127, 127]]) {
    expect(pixel(x, y), x + ',' + y).toEqual([0, 0, 0, 0]);
  }
});

it('routes eleven adult horses and four marking overlays independently of file order and unrelated layers', async () => {
  const sheet = horseMarker(3);
  const sheets = Object.fromEntries(legacyMobs.map(id => [active + 'horse/' + id + '.png', sheet]));
  const meta = horseSheet + '.mcmeta';
  const unsupported = [active + 'horse/donkey_baby.png', active + 'equipment/horse_saddle/saddle.png',
    active + 'equipment/horse_body/iron.png', active + 'horse/donkey_n.png', active + 'horse/donkey_s.png'];
  const extra = Object.fromEntries(unsupported.map(p => [p, sheet]));
  const only = await run('je', '26.4.0', '1.12.2', extra, true);
  expect(only.report).toMatchObject({ convertedCount: 0, zeroConversionReason: 'UNSUPPORTED_TARGET' });
  const texture = json({ texture: { blur: false } });
  for (const rev of [false, true]) {
    const { out, report } = await run('je', '26.4.0', '1.12.2', {
      ...sheets, ...extra, [meta]: texture, [original(horseSheet)]: png,
    }, true, rev, rev);
    expect(out[original(horseSheet)]).toEqual(png);
    expect(out[meta]).toEqual(texture);
    expect(report.skippedCount).toBe(unsupported.length);
    for (const p of [...Object.keys(sheets), ...unsupported]) {
      const details = report.details.filter(d => d.filename === p);
      expect(details).toHaveLength(1);
      const skip = unsupported.includes(p);
      expect(details[0]).toMatchObject({ status: skip ? 'skipped' : 'converted', warning: true });
      expect(out[original(p).replace('originals/', 'originals-2/')]).toEqual(sheet);
      if (skip) expect(out[p]).toBeUndefined();
      else {
        const image = decodePngToRgbaSync(out[p])!;
        expect([image.width, image.height]).toEqual([384, 384]);
        // 3× half-texel ties on the mirrored rear leg and turned tail.
        for (const [x, y, u, v] of [[246, 102, 170, 75], [147, 11, 154, 120]]) {
          const i = (y * image.width + x) * 4;
          expect([...image.rgba.slice(i, i + 4)]).toEqual([u, v, (u + v) % 251, (u + v) % 4 * 85]);
        }
        const longEar = p.endsWith('/donkey.png') || p.endsWith('/mule.png');
        const ear = 4 * (image.width * (longEar ? 13 : 1) * 3 + 1);
        expect([...image.rgba.slice(ear, ear + 2)]).toEqual(longEar ? [1, 39] : [58, 51]);
      }
    }
  }
});

it('keeps the Java horse Beta opt-in and protects metadata, independent models and other release pairs', async () => {
  const sheet = horseMarker(2);
  for (const opt of [null, false]) {
    const { out } = await run('je', '26.4.0', '1.12.2', { ...activeStone, [horseSheet]: sheet }, opt);
    expect(out[original(horseSheet)]).toEqual(sheet);
    expect(out[horseSheet]).toBeUndefined();
  }
  const animated = { [horseSheet]: sheet, [horseSheet + '.mcmeta']: json({ animation: { frametime: 3 } }) };
  const held = await run('je', '26.4.0', '1.12.2', { ...activeStone, ...animated }, true);
  for (const [p, bytes] of Object.entries(animated)) {
    expect(held.out[p]).toBeUndefined();
    expect(held.out[original(p)]).toEqual(bytes);
  }
  const custom = await run('je', '26.4.0', '1.12.2', {
    [horseSheet]: sheet, 'assets/minecraft/optifine/cem/donkey.jem': json({ textureSize: [64, 64] }),
  }, true);
  expect(custom.out[horseSheet]).toEqual(sheet);
  for (const [a, b] of [['26.4.0', '26.4.0'], ['26.4.0', '1.13.0'], ['26.3.0', '1.12.2'], ['1.12.2', '26.4.0']]) {
    expect((await run('je', a, b, { [horseSheet]: sheet }, true)).out[horseSheet]).toEqual(sheet);
  }
});

// Same path, different UV: the two mooshroom names survive 1.21.5.
function raisedCow(scale = 1, kind: 'color' | 'material' | 'hole' | 'extra' = 'color', tga = false) {
  const size = 64 * scale;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
    const p = 4 * (size * y + x);
    const nose = x >= 2 * scale && x < 8 * scale && y >= 34 * scale && y < 37 * scale;
    rgba[p] = x;
    rgba[p + 1] = y;
    rgba[p + 2] = kind === 'material' ? 92 : 73;
    rgba[p + 3] = kind === 'material' ? (x + y) % 256 : nose ? 255 : y < size / 2 ? 210 : 0;
  }
  if (kind === 'hole') rgba[4 * (size * 34 + 2) * scale + 3] = 175;
  if (kind === 'extra') rgba[rgba.length - 1] = 255;
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(size, size, rgba);
}

const cowsJE = je + 'entity/cow/';
const cowsBE = be + 'cow/';

it.each([1, 2, 3, 4, 8, 16])('projects only the adult nose into the flat face in a Java downgrade at %dx', async scale => {
  const color = raisedCow(scale), normal = raisedCow(scale, 'material');
  const src = cowsJE + 'cow_temperate', dst = cowsJE + 'cow';
  const files = { [src + '.png']: color, [src + '_n.png']: normal };
  const { out, report } = await run('je', '26.4.0', '1.12.2', files, true, true, scale % 2 === 0);
  for (const suffix of ['.png', '_n.png']) {
    const path = dst + suffix;
    expect(out[path], path).toBeDefined();
    const image = decodePngToRgbaSync(out[path])!;
    expect([image.width, image.height]).toEqual([64 * scale, 32 * scale]);
    const source = decodePngToRgbaSync(files[src + suffix])!;
    const expected = source.rgba.slice(0, image.rgba.length);
    for (let y = 0; y < 3 * scale; ++y) {
      const p = ((34 * scale + y) * image.width + 2 * scale) * 4;
      const q = ((11 * scale + y) * image.width + 7 * scale) * 4;
      expected.set(source.rgba.subarray(p, p + 24 * scale), q);
    }
    expect(image.rgba.every((v, i) => v === expected[i])).toBe(true);
    expect(out['packbridge-originals/cow/cow_temperate' + suffix].every((v, i) => v === files[src + suffix][i])).toBe(true);
    expect(report.details.find(d => d.filename === src + suffix)).toMatchObject({
      status: 'converted', outputPath: path, warning: true, reason: expect.stringMatching(/muzzle/),
    });
  }
});

it('uses version-specific adult coats without mapping baby, regional or unavailable brown skins', async () => {
  const modern = raisedCow();
  for (const reversed of [true, false]) {
    for (const [v, from, to, expectRed] of [
      ['1.21.5', 'red_mooshroom', '1.21.4', 'red_mooshroom'],
      ['26.4.0', 'mooshroom_red', '1.14.0', 'red_mooshroom'],
      ['26.1.0', 'mooshroom_red', '1.13.0', 'mooshroom'],
    ]) {
      const brown = from === 'red_mooshroom' ? 'brown_mooshroom' : 'mooshroom_brown';
      const { out } = await run('je', v, to, {
        [cowsJE + from + '.png']: modern, [cowsJE + brown + '.png']: modern,
        [cowsJE + 'cow_warm.png']: modern, [cowsJE + 'cow_temperate_baby.png']: modern,
      }, true, false, reversed);
      expect(decodePngToRgbaSync(out[cowsJE + expectRed + '.png'])?.height).toBe(32);
      expect(!!out[cowsJE + 'brown_mooshroom.png']).toBe(to !== '1.13.0');
      expect(out[cowsJE + 'cow.png']).toBeUndefined();
    }
  }
});

it('moves the matching Bedrock set, explicit texture list and TGA together; protects the source', async () => {
  const from = cowsBE + 'cow_v2', to = cowsBE + 'cow';
  const files = {
    [from + '.tga']: raisedCow(2, 'color', true),
    [from + '_normal.png']: raisedCow(2, 'material'),
    [from + '.texture_set.json']: json({ format_version: '1.16.100', 'minecraft:texture_set': { color: 'cow_v2', normal: from + '_normal' } }),
    'textures/textures_list.json': json([from, from + '.tga', from + '_normal.png']),
  };
  for (const reversed of [true, false]) {
    const { out } = await run('be', '1.26.70', '1.21.50', files, true, true, reversed);
    expect(out[to + '.tga']).toBeDefined();
    const img = decodeTgaToRgba(out[to + '.tga'])!;
    expect([img.width, img.height]).toEqual([128, 64]);
    const at = (22 * 128 + 14) * 4;
    expect([...img.rgba.slice(at, at + 4)]).toEqual([4, 68, 73, 255]);
    expect([...decodePngToRgbaSync(out[to + '_normal.png'])!.rgba.slice(at, at + 4)]).toEqual([4, 68, 92, 72]);
    expect(JSON.parse(strFromU8(out[to + '.texture_set.json']))['minecraft:texture_set']).toEqual({ color: 'cow', normal: to + '_normal' });
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([to, to + '.tga', to + '_normal.png']);
    expect(out['packbridge-originals/' + from + '.tga']).toEqual(files[from + '.tga']);
  }
});

it('retains a prepared flat sheet and does not detach materials, shared references, or custom UVs', async () => {
  const a = cowsJE + 'cow_temperate', b = cowsJE + 'cow';
  const skin = raisedCow(), side = raisedCow(1, 'material'), bed = cowsBE + 'cow_v2';
  const set = (normal: string) => json({ 'minecraft:texture_set': { color: 'cow_v2', normal } });
  const javaCases: Record<string, Uint8Array>[] = [
    { [b + '.png']: alt, [b + '_n.png']: png },
    { [a + '_n.png']: raisedCow(2, 'material') },
    { [a + '.png.mcmeta']: json({ animation: {} }) },
    { 'assets/minecraft/optifine/cem/cow.jem': json({ models: [] }) },
    { [a + '.png']: raisedCow(1, 'extra') }, { [a + '.png']: raisedCow(1, 'hole') },
  ];
  const bedrockCases: Record<string, Uint8Array>[] = [
    { [bed + '.tga']: raisedCow(1, 'color', true) },
    { [bed + '.texture_set.json']: set('cow_v2_normal') },
    { [bed + '.texture_set.json']: set('shared'), [cowsBE + 'shared.png']: side },
    { [bed + '.texture_set.json']: set('cow_v2_normal.tga'), [bed + '_normal.png']: side },
    { [cowsBE + 'other.texture_set.json']: json({ 'minecraft:texture_set': { color: 'cow_v2' } }) },
    { 'models/entity/other.geo.json': json({ 'geometry.cow.v2': { bones: [] } }) },
    { 'entity/other.entity.json': json({ 'minecraft:client_entity': { description: { textures: { custom: bed } } } }) },
    { ['subpacks/high/' + bed + '.png']: skin },
  ];
  for (const reversed of [true, false]) {
    for (const other of javaCases) {
      const files = { [a + '.png']: skin, ...other };
      const { out, report } = await run('je', '26.4.0', '1.12.2', files, true, true, reversed);
      for (const [name, bytes] of Object.entries(files)) expect(out[name]).toEqual(bytes);
      expect(report.details.find(d => d.filename === a + '.png')?.warning).toBe(true);
      expect(out[b + '.png']).toEqual(files[b + '.png']);
    }
    for (const more of bedrockCases) {
      const { out, report } = await run('be', '1.26.70', '1.21.50', { [bed + '.png']: skin, ...more }, true, true, reversed);
      expect(out[bed + '.png']).toEqual(skin);
      expect(out[cowsBE + 'cow.png']).toBeUndefined();
      expect(report.details.find(d => d.filename === bed + '.png')?.warning).toBe(true);
    }
  }
});

it('requires an active adult, model opt-in and a verified edition boundary', async () => {
  const skin = raisedCow(), s = cowsJE + 'cow_temperate.png', t = cowsBE + 'cow_v2.png';
  for (const model of [false, null]) {
    const a = await run('je', '26.4.0', '1.12.2', { [s]: skin }, model);
    const b = await run('be', '1.26.70', '1.21.50', { [t]: skin }, model);
    expect(a.out[s]).toEqual(skin);
    expect(b.out[t]).toEqual(skin);
    expect(a.out[cowsJE + 'cow.png']).toBeUndefined();
    expect(b.out[cowsBE + 'cow.png']).toBeUndefined();
  }
  for (const [v, to] of [['1.26.71', '1.21.50'], ['1.26.70', '1.17.0'], ['1.26.70', '1.26.60']]) {
    const { out } = await run('be', v, to, { [t]: skin }, true);
    expect(out[t]).toEqual(skin);
    expect(out[cowsBE + 'cow.png']).toBeUndefined();
  }
  const old = cowsJE + 'temperate_cow.png';
  const same = await run('je', '26.4.0', '26.4.0', { [s]: skin }, true);
  const alias = await run('je', '26.4.0', '1.12.2', { [old]: skin }, true);
  expect(same.out[s]).toEqual(skin);
  expect(alias.out[old]).toEqual(skin);
  expect(alias.out[cowsJE + 'cow.png']).toBeUndefined();
});

it('keeps an already flat mooshroom on its active path and only archives unsafe raised sheets', async () => {
  const stem = cowsJE + 'red_mooshroom';
  const legacy = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(203));
  const filename = stem + '.png', backup = 'packbridge-originals/cow/red_mooshroom.png';
  for (const [bytes, safe] of [[legacy, true], [raisedCow(1, 'extra'), false]] as const) {
    const { out, report } = await run('je', '1.21.5', '1.21.4', { [filename]: bytes, [je + 'block/stone.png']: png }, true);
    expect(out[safe ? filename : backup]).toEqual(bytes);
    expect(out[safe ? backup : filename]).toBeUndefined();
    expect(report.details.find(d => d.filename === filename)).toMatchObject({
      warning: true, status: safe ? 'converted' : 'skipped', outputPath: safe ? filename : backup,
    });
  }
});

it('does not offer a 1.12.2 conversion for 26.4 skins without a target binding', async () => {
  const stem = active + 'allay/allay';
  const absent = {
    [stem + '.png']: png, [stem + '_n.png']: alt, [stem + '_s.png']: png,
    [stem + '.png.mcmeta']: json({ texture: { blur: false } }), [active + 'fox/fox.png']: png,
  };
  for (const enabled of [true, false, null]) for (const reversed of [true, false]) {
    const only = await run('je', '26.4.0', '1.12.2', absent, enabled, true, reversed);
    expect(only.report).toMatchObject({ convertedCount: 0, errorCount: 0, zeroConversionReason: 'UNSUPPORTED_TARGET' });
    expect(Object.keys(only.out)).toHaveLength(0);
    const baseline = await run('je', '26.4.0', '1.12.2', activeStone, enabled, false, reversed);
    const mix = await run('je', '26.4.0', '1.12.2', { ...activeStone, ...absent }, enabled, true, reversed);
    expect(mix.report.convertedCount).toBe(baseline.report.convertedCount);
    expect(mix.report.skippedCount).toBe(baseline.report.skippedCount + Object.keys(absent).length);
    for (const [path, bytes] of Object.entries(absent)) {
      const details = mix.report.details.filter(d => d.filename === path);
      expect(details).toHaveLength(1);
      expect(details[0]).toMatchObject({
        status: 'skipped', outputPath: original(path), warning: true, reason: expect.stringMatching(/1\.12\.2.*slot/),
      });
      expect(details[0].reason).not.toMatch(/underlying pack/);
      expect(mix.out[path]).toBeUndefined();
      expect(mix.out[original(path)]).toEqual(bytes);
    }
    expect(mix.out[je + 'blocks/stone.png']).toEqual(png);
  }
});

it('keeps real 1.12.2 aliases, custom model consumers and unknown names separate from absent roles', async () => {
  const normal = active + 'allay/allay', pbr = normal + '_n.png';
  const item = active + 'fox/fox.png';
  const files = {
    [normal + '.png']: png, [pbr]: alt, [item]: png,
    [active + 'allay/independent.png']: png,
    [active + 'zombie/drowned.png']: alt,
    'assets/minecraft/optifine/cem/drowned2.jem': json({ models: [] }),
    'assets/other/textures/entity/allay/allay.png': alt,
    'assets/minecraft/optifine/cem/creeper.jem': json({ texture: 'minecraft:entity/allay/allay.png' }),
    'assets/minecraft/models/item/apple.json': json({ parent: 'item/generated', textures: { layer0: 'minecraft:entity/fox/fox' } }),
  };
  const cat = active + 'cat/';
  for (const order of [false, true]) {
    const { out } = await run('je', '26.4.0', '1.12.2', {
      ...files, [cat + 'cat_black.png']: alt, [cat + 'cat_siamese.png']: png, [cat + 'cat_red.png']: alt,
    }, true, true, order);
    for (const [k, v] of Object.entries(files)) if (k.endsWith('.png')) expect(out[k], k).toEqual(v);
    for (const coat of ['black', 'siamese', 'red']) expect(out[cat + coat + '.png']).toEqual(coat === 'siamese' ? png : alt);
  }
  for (const [s, t] of [['26.4.0', '26.4.0'], ['26.4.0', '1.19.0'], ['26.3.0', '1.12.2']]) {
    const { out } = await run('je', s, t, { [normal + '.png']: png }, true);
    expect(out[normal + '.png']).toEqual(png);
  }
});

const bePig = be + 'pig/pig';

it.each([1, 2, 3, 4, 8, 16])('maps Bedrock adult pig artwork to the active 64×32 or 64×64 sheet at %dx', async scale => {
  const w = scale * 64;
  const pixels = new Uint8Array(w * w * 2);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 31 + (i >> 8)) & 255;
  for (const upgrade of [true, false]) {
    const from = upgrade ? bePig : bePig + '_v3', to = upgrade ? bePig + '_v3' : bePig;
    const rgba = new Uint8Array(upgrade ? pixels.length : 2 * pixels.length);
    rgba.set(pixels);
    const height = upgrade ? w / 2 : w;
    const name = from.slice(from.lastIndexOf('/') + 1);
    const input = {
      [from + '.png']: encodeRgbaToPngSync(w, height, rgba),
      [from + '_normal.tga']: encodeRgbaToTgaSync(w, height, rgba),
      [from + '.texture_set.json']: json({ 'minecraft:texture_set': { color: name, normal: './' + name + '_normal.tga' } }),
      'textures/textures_list.json': json([from, from + '_normal.tga']),
    };
    const { out } = await run('be', upgrade ? '1.21.50' : '1.26.70', upgrade ? '1.26.50' : '1.20.80',
      input, true, true, !upgrade);
    expect(out[to + '.png']).toBeDefined();
    for (const image of [decodePngToRgbaSync(out[to + '.png'])!, decodeTgaToRgba(out[to + '_normal.tga'])!]) {
      expect([image.width, image.height]).toEqual([w, upgrade ? w : w / 2]);
      expect(image.rgba.every((v, i) => v === (pixels[i] ?? 0))).toBe(true);
    }
    const active = upgrade ? 'pig_v3' : 'pig';
    expect(parseJsonc(strFromU8(out[to + '.texture_set.json']))).toEqual({
      'minecraft:texture_set': { color: active, normal: './' + active + '_normal.tga' },
    });
    expect(parseJsonc(strFromU8(out['textures/textures_list.json']))).toEqual([to, to + '_normal.tga']);
    expect(out[from + '.png']).toBeUndefined();
  }
});

it('keeps ambiguous, nonstandard or disabled Bedrock pig families untouched in either ZIP order', async () => {
  const a = bePig + '.png', b = bePig + '_v3.png';
  const skin = encodeRgbaToPngSync(64, 32, new Uint8Array(8192).fill(112));
  const large = encodeRgbaToPngSync(64, 64, new Uint8Array(16384).fill(153));
  const source = '1.21.50', target = '1.26.70';
  for (const reverse of [true, false]) {
    for (const [model, extra] of [
      [false, {}], [null, {}], [true, { [b]: large }], [true, { [bePig + '.tga']: tga }],
      [true, { [bePig + '_normal.png']: png }],
      [true, { [bePig + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'other' } }) }],
      [true, { 'entity/custom.json': json({ 'minecraft:client_entity': { description: { identifier: 'minecraft:pig' } } }) }],
      [true, { 'models/entity/animal.geo.json': json({ description: { identifier: 'geometry.pig.v3' } }) }],
      [true, { ['subpacks/alt/' + a]: skin }],
    ] as [boolean | null, Record<string, Uint8Array>][]) {
      const { out, report } = await run('be', source, target, { [a]: skin, ...extra }, model, true, reverse);
      expect(out[a]).toEqual(skin);
      expect(out[b]).toEqual(extra[b]);
      expect(report.details.find(d => d.filename === a)?.warning).toBe(true);
    }
    const { out, report } = await run('be', target, source, { [b]: large }, true, false, reverse);
    expect(out[b]).toEqual(large);
    expect(out[a]).toBeUndefined();
    expect(report.details.find(d => d.filename === b)?.warning).toBe(true);
  }
});

it('keeps regional, baby and saddle roles separate from the Bedrock pig body', async () => {
  const pixels = new Uint8Array(16384);
  pixels[2] = 123;
  const source = encodeRgbaToPngSync(64, 64, pixels);
  const other = { [bePig + '_warm.png']: png, [bePig + '_cold.png']: alt,
    [bePig + '_temperate_baby.png']: png, [be + 'saddle_v2.png']: alt };
  const { out } = await run('be', '1.26.50', '1.12.0', { [bePig + '_v3.png']: source, ...other }, true);
  expect(out[bePig + '.png']).toEqual(encodeRgbaToPngSync(64, 32, pixels.slice(0, 8192)));
  for (const [key, value] of Object.entries(other)) expect(out[key]).toEqual(value);
  expect(out[bePig + '_saddle.png']).toBeUndefined();
});

it('keeps lower channel data and hidden RGB recoverable when shrinking the Bedrock pig canvas', async () => {
  const body = bePig + '_v3', pixels = new Uint8Array(64 * 64 * 4);
  pixels[3] = 239;
  pixels[8192] = 123;
  const skin = encodeRgbaToPngSync(64, 64, pixels);
  pixels[8195] = 41;
  const mers = encodeRgbaToTgaSync(64, 64, pixels);
  const input = {
    [body + '.png']: skin, [body + '_mers.tga']: mers,
    [body + '.texture_set.json']: json({ 'minecraft:texture_set': {
      color: 'pig_v3', metalness_emissive_roughness_subsurface: 'pig_v3_mers',
    } }),
  };
  const old = await run('be', '1.26.60', '1.21.0', input, true, true);
  for (const [key, bytes] of Object.entries(input)) {
    expect(old.out[key]).toEqual(bytes);
    expect(old.report.details.find(d => d.filename === key)?.reason).toMatch(/does not support this texture set/);
  }
  const { out, report } = await run('be', '1.26.60', '1.21.50', input, true, true);
  for (const suffix of ['.png', '_mers.tga']) {
    const key = body + suffix;
    expect(out['packbridge-originals/' + key]).toEqual(input[key]);
    expect(report.details.find(d => d.filename === key)?.warning).toBe(true);
    const read = suffix === '.png' ? decodePngToRgbaSync : decodeTgaToRgba;
    expect(read(out[bePig + suffix])!.rgba).toEqual(pixels.slice(0, 8192));
  }
});

const oldMount = bePig + '_saddle', newMount = be + 'saddle_v2';

function pigPair(scale: number, upgrade: boolean) {
  const width = 64 * scale, size = width * width * 4;
  const skin = new Uint8Array(size / 2), gear = new Uint8Array(size);
  for (let i = 0; i < skin.length; i += 4) {
    skin[i] = i / 4;
    skin[i + 1] = i / 4 / width;
    skin[i + 2] = 36;
    skin[i + 3] = 255;
  }
  skin[3] = 0;
  const mounted = skin.slice();
  // The two end caps, both sides, front and rear in the legacy body net.
  for (const [x, y] of [[36, 8], [55, 15], [28, 16], [45, 31], [53, 31], [63, 31]]) {
    const i = (((y + 1) * scale - 1) * width + (x + 1) * scale - 1) * 4;
    const mark = [228, x, y, 255];
    mounted.set(mark, i);
    gear.set(mark, i + 24 * width * scale * 4);
  }
  const full = new Uint8Array(size);
  full.set(skin);
  const from = upgrade ? bePig : bePig + '_v3', src = upgrade ? oldMount : newMount;
  const to = upgrade ? bePig + '_v3' : bePig, dst = upgrade ? newMount : oldMount;
  const h = upgrade ? width / 2 : width;
  const input = {
    [from + '.png']: encodeRgbaToPngSync(width, h, upgrade ? skin : full),
    [src + '.tga']: encodeRgbaToTgaSync(width, h, upgrade ? mounted : gear),
    'textures/textures_list.json': json([from, src + '.tga']),
  };
  return { input, src, dst, from, to, width, h, expected: upgrade ? gear : mounted };
}

it.each([1, 2, 3, 4, 8, 16].flatMap(scale => [true, false].map(upgrade => ({ scale, upgrade }))))(
  'moves all six Bedrock pig saddle faces at $scale× with upgrade=$upgrade', async ({ scale, upgrade }) => {
    const { input, src, dst, to, width, expected } = pigPair(scale, upgrade);
    const { out, report } = await run('be', upgrade ? '1.21.50' : '1.26.70', upgrade ? '1.26.50' : '1.20.80',
      input, true, true, !upgrade);
    expect(out[dst + '.tga']).toBeDefined();
    const img = decodeTgaToRgba(out[dst + '.tga'])!;
    expect([img.width, img.height]).toEqual([width, upgrade ? width : width / 2]);
    expect(img.rgba.every((v, i) => v === expected[i])).toBe(true);
    expect(out['packbridge-originals/' + src + '.tga'].every((v, i) => v === input[src + '.tga'][i])).toBe(true);
    expect(parseJsonc(strFromU8(out['textures/textures_list.json']))).toEqual([to, dst + '.tga']);
    const details = report.details.filter(d => d.filename === src + '.tga');
    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({ status: 'converted', warning: true, outputPath: dst + '.tga' });
  });

it('moves matched Bedrock pig saddle channels using the color mask, including transparent channel data', async () => {
  for (const upgrade of [true, false]) {
    const { input, from, src, dst, width, h } = pigPair(1, upgrade);
    const set = (p: string) => json({ 'minecraft:texture_set': {
      color: p, metalness_emissive_roughness: p + '_mer',
    } });
    const skin = new Uint8Array(64 * 32 * 4).fill(89);
    const body = new Uint8Array(width * h * 4);
    body.set(skin);
    const saddle = upgrade ? skin.slice() : new Uint8Array(width * h * 4);
    const idx = ((upgrade ? 8 : 32) * 64 + 36) * 4;
    saddle.set([118, 61, 57, 0], idx);
    const { out } = await run('be', upgrade ? '1.21.50' : '1.26.70', upgrade ? '1.26.50' : '1.21.50', {
      ...input, [from + '.texture_set.json']: set(from), [src + '.texture_set.json']: set(src),
      [from + '_mer.png']: encodeRgbaToPngSync(width, h, body), [src + '_mer.png']: encodeRgbaToPngSync(width, h, saddle),
    }, true, false, true);
    const at = ((upgrade ? 32 : 8) * 64 + 36) * 4;
    expect(out[dst + '_mer.png']).toBeDefined();
    const img = decodePngToRgbaSync(out[dst + '_mer.png'])!;
    expect(Array.from(img.rgba.slice(at, at + 4))).toEqual([118, 61, 57, 0]);
    expect(img.rgba[0]).toBe(upgrade ? 0 : 89);
    expect(parseJsonc(strFromU8(out[dst + '.texture_set.json']))).toEqual(parseJsonc(strFromU8(set(dst))));
  }
});

it('never mistakes an independent skin or an unsupported pig material for a saddle', async () => {
  for (const upgrade of [true, false]) {
    const { input, src, from, dst, width, h } = pigPair(1, upgrade);
    const changed = (offset: number, alpha: number) => {
      const img = decodeTgaToRgba(input[src + '.tga'])!;
      img.rgba.set([173, 8, 7, alpha], offset * 4);
      return encodeRgbaToTgaSync(width, h, img.rgba);
    };
    for (const reverse of [false, true]) for (const extra of [
      { [src + '.tga']: changed(15, 255) },
      { [src + '.tga']: changed((upgrade ? 8 : 32) * 64 + 36, 151) },
      { [dst + '.png']: alt }, { [src + '.png']: png }, { [from + '.tga']: tga }, { [src + '_normal.png']: png },
      { [from + '_normal.png']: input[from + '.png'], [src + '_normal.tga']: input[src + '.tga'],
        [from + '.texture_set.json']: json({ 'minecraft:texture_set': { color: from } }),
        [src + '.texture_set.json']: json({ 'minecraft:texture_set': { color: src, normal: src + '_normal' } }) },
      { 'render_controllers/override.json': json({ render_controllers: { 'controller.render.saddle': {} } }) },
    ] as Record<string, Uint8Array>[]) {
      const files = { ...input, ...extra };
      const { out, report } = await run('be', upgrade ? '1.20.80' : '1.26.70', upgrade ? '1.26.70' : '1.20.80',
        files, true, false, reverse);
      expect(out[dst + '.tga']).toBeUndefined();
      expect(out[src + '.tga']).toEqual(files[src + '.tga']);
      expect(report.details.find(d => d.filename === src + '.tga')?.warning).toBe(true);
    }
  }
});

it.each([true, false])('reports a pig saddle conflict only when both version names are present, upgrade=%s', async upgrade => {
  const [a, b] = upgrade ? ['1.21.50', '1.26.50'] : ['1.26.50', '1.21.50'];
  const { input, src, dst } = pigPair(1, upgrade);
  const other = pigPair(1, !upgrade).input;
  for (const reverse of [false, true]) {
    const files = { ...input, [dst + '.tga']: other[dst + '.tga'] };
    const { out, report } = await run('be', a, b, files, true, true, reverse);
    for (const key of [src + '.tga', dst + '.tga']) {
      expect(out[key]).toEqual(files[key]);
      expect(report.details.filter(d => d.filename === key)).toEqual([
        expect.objectContaining({ warning: true, reason: expect.stringContaining('both versions') }),
      ]);
    }
  }
});

it.each([true, false])('holds inactive pig sheets without activating stale destination names, upgrade=%s', async upgrade => {
  const [src, dst] = upgrade ? ['1.21.50', '1.26.50'] : ['1.26.50', '1.21.50'];
  const { from, input, src: saddle } = pigPair(1, !upgrade);
  const stone = 'textures/blocks/stone.png';
  const alias = saddle + '.tga';
  const maps = { [alias]: input[alias], [saddle + '_normal.png']: png,
    [saddle + '.texture_set.json']: json({ 'minecraft:texture_set': { color: saddle, normal: saddle + '_normal' } }),
    [from + '.png']: input[from + '.png'] };
  const files = { [stone]: alt, ...maps, 'textures/textures_list.json': json([stone, ...Object.keys(maps), from, saddle]) };
  for (const reverse of [true, false]) {
    const { out, report } = await run('be', src, dst, files, true, true, reverse);
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([stone]);
    for (const [path, bytes] of Object.entries(maps)) {
      expect(out[path]).toBeUndefined();
      expect(out['packbridge-originals/' + path]).toEqual(bytes);
      expect(report.details.filter(d => d.filename === path)).toEqual([
        expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringMatching(/inactive pig.*expected/i) }),
      ]);
    }
    const lone = await run('be', src, dst, { [stone]: alt, [alias]: input[alias] }, true, false, reverse);
    expect(lone.out[alias]).toBeUndefined();
    expect(lone.out['packbridge-originals/' + alias]).toEqual(input[alias]);
    expect(lone.report.skippedCount).toBe(1);
    const only = await run('be', src, dst, { [alias]: input[alias] }, true, true, reverse);
    expect(only.report.convertedCount).toBe(0);
    expect(only.out).toEqual({});
    for (const model of [true, false, null]) {
      const custom: Record<string, Uint8Array> = model
        ? { 'render_controllers/test.json': json({ render_controllers: { 'controller.render.saddle': {} } }) } : {};
      const keep = await run('be', src, dst, { [stone]: alt, [alias]: input[alias], ...custom }, model, true, reverse);
      expect(keep.out[alias]).toEqual(input[alias]);
      expect(keep.report.details.find(d => d.filename === alias)?.reason).not.toMatch(/both versions/i);
    }
  }
});

it.each(['1.12.0', '1.14.0', '1.16.0', '1.18.0', '1.19.0'])('projects Bedrock muzzles only onto available flat coats in %s', async target => {
  const stems = ['cow', 'mooshroom', 'brown_mooshroom'];
  for (const reverse of [false, true]) {
    const files: Record<string, Uint8Array> = { 'textures/blocks/stone.png': raisedCow() };
    for (const [i, name] of stems.entries()) {
      const src = cowsBE + name + '_v2';
      files[src + (i === 1 ? '.tga' : '.png')] = raisedCow(2, 'color', i === 1);
      files[src + '_normal.png'] = raisedCow(2, 'material');
    }
    files['textures/textures_list.json'] = json(Object.keys(files));
    const { out, report } = await run('be', '1.26.70', target, files, true, true, reverse);
    const list: string[] = JSON.parse(strFromU8(out['textures/textures_list.json']));
    for (const [i, name] of stems.entries()) {
      const base = cowsBE + name, src = base + '_v2', old = i === 2 && target === '1.12.0';
      for (const suffix of [i === 1 ? '.tga' : '.png', '_normal.png']) {
        const dst = base + suffix;
        const d = report.details.find(e => e.filename === src + suffix);
        expect(out['packbridge-originals/' + src + suffix]).toEqual(files[src + suffix]);
        expect(list).not.toContain(src + suffix);
        if (old || (suffix === '_normal.png' && ['1.12.0', '1.14.0', '1.16.0'].includes(target))) {
          expect(out[dst]).toBeUndefined();
          expect(d).toMatchObject({ status: 'skipped', warning: true, reason: expect.stringMatching(old ? /brown/i : /1\.16\.100/) });
          continue;
        }
        expect(list).toContain(dst);
        expect(d).toMatchObject({ status: 'converted', warning: true, outputPath: dst, reason: expect.stringMatching(/muzzle/) });
        const read = suffix === '.tga' ? decodeTgaToRgba : decodePngToRgbaSync;
        const original = read(files[src + suffix])!, actual = read(out[dst])!;
        expect([actual.width, actual.height]).toEqual([128,64]);
        const expected = original.rgba.slice(0, 128 * 64 * 4);
        for (let y = 0; y < 6; ++y) {
          const start = 4 * ((68 + y) * 128 + 4);
          expected.set(original.rgba.subarray(start, start + 12 * 4), 4 * ((22 + y) * 128 + 14));
        }
        expect(actual.rgba.every((v, i) => v === expected[i])).toBe(true);
      }
    }
  }
});

it('keeps distinct Bedrock cow layers and model overrides across older flat targets', async () => {
  const a = cowsBE + 'cow_v2.png', b = cowsBE + 'cow.png', skin = raisedCow();
  for (const extra of [
    { [b]: raisedCow(2) }, { 'models/entity/cow.geo.json': json({}) }, { [cowsBE + 'cow_v2.tga']: raisedCow(1, 'color', true) },
    { [cowsBE + 'cow_v2_normal.png']: raisedCow(2, 'material') }, { [a]: raisedCow(1, 'hole') },
  ]) {
    const { out, report, input } = await run('be', '1.26.60', '1.18.0', { [a]: skin, ...extra }, true, true);
    expect(out[a]).toEqual(input[a]);
    expect(out[b]).toEqual(input[b]);
    expect(report.details.some(d => d.filename === a && d.warning)).toBe(true);
  }
  for (const model of [false, null]) {
    const { out } = await run('be', '1.26.50', '1.12.0', { [a]: skin }, model);
    expect(out[a]).toEqual(skin);
    expect(out[b]).toBeUndefined();
  }
});

it.each(['1.14.0', '1.16.0', '1.18.0', '1.19.0', '1.21.0', '1.21.50'])('keeps the usable Bedrock cow channels on %s with a newer set', async target => {
  const src = cowsBE + 'cow_v2', dst = cowsBE + 'cow', key = 'metalness_emissive_roughness_subsurface';
  const hasSet = ['1.18.0', '1.19.0', '1.21.0', '1.21.50'].includes(target);
  const mers = target === '1.21.50';
  const files = {
    [src + '.png']: raisedCow(),
    [src + '_mers.tga']: raisedCow(1, 'material', true),
    [src + '_normal.png']: raisedCow(1, 'material'),
    [src + '.texture_set.json']: json({ format_version: '1.21.30', 'minecraft:texture_set': {
      color: 'cow_v2', normal: 'cow_v2_normal', [key]: 'cow_v2_mers',
    } }),
  };
  for (const reverse of [false, true]) {
    const { out, report } = await run('be', '1.26.50', target, { ...files, 'textures/textures_list.json': json(Object.keys(files).slice(0,3)) }, true, true, reverse);
    expect(out[dst + '.png']).toBeDefined();
    expect(decodePngToRgbaSync(out[dst + '.png'])!.height).toBe(32);
    const list: string[] = JSON.parse(strFromU8(out['textures/textures_list.json']));
    for (const path of Object.keys(files)) {
      expect(out['packbridge-originals/' + path]).toEqual(files[path]);
      expect(list).not.toContain(path);
    }
    const set = dst + '.texture_set.json';
    if (hasSet) {
      const data = JSON.parse(strFromU8(out[set]));
      expect(data.format_version).toBe(mers ? '1.21.30' : '1.16.100');
      expect(data['minecraft:texture_set']).toEqual({
        color: 'cow', normal: 'cow_normal', [mers ? key : 'metalness_emissive_roughness']: 'cow_mers',
      });
      expect(list).toContain(dst + '_mers.tga');
      const at = (11 * 64 + 7) * 4;
      expect([...decodeTgaToRgba(out[dst + '_mers.tga'])!.rgba.slice(at, at + 4)]).toEqual([mers ? 2 : 0, 34, 92, 36]);
      if (!mers) expect(report.details.some(d => d.outputPath === set && d.reason?.includes('subsurface'))).toBe(true);
    } else {
      expect(out[set]).toBeUndefined();
      expect(out[dst + '_mers.tga']).toBeUndefined();
      expect(list).toEqual([dst + '.png']);
      expect(report.details.filter(d => d.status === 'skipped' && d.reason?.includes('1.16.100'))).toHaveLength(3);
    }
  }
});

it('does not reassign the brown variant to the only red skin in Bedrock 1.12', async () => {
  const brown = cowsBE + 'brown_mooshroom.png', red = cowsBE + 'mooshroom.png';
  for (const version of ['1.14.0', '1.20.0', '1.21.50']) {
    const { out, report } = await run('be', version, '1.12.0', {
      [brown]: png, [red]: png, 'textures/textures_list.json': json([brown, red]),
    }, true);
    expect(out[red]).toEqual(png);
    expect(out[brown]).toBeUndefined();
    expect(out['packbridge-originals/' + brown]).toEqual(png);
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([red]);
    expect(report.details.find(d => d.filename === brown)).toMatchObject({
      status: 'skipped', warning: true, reason: expect.stringMatching(/brown/i),
    });
  }
});

it('downgrades the active cow material using the winning metalness or subsurface value, including ties', async () => {
  const src = cowsBE + 'cow_v2', dst = cowsBE + 'cow';
  const key = 'metalness_emissive_roughness_subsurface', mer = 'metalness_emissive_roughness';
  const rgba = new Uint8Array(64 * 64 * 4);
  rgba.set([21, 52, 77, 20, 54, 88, 92, 54, 64, 100, 180, 128], (34 * 64 + 2) * 4);
  const raw = encodeRgbaToPngSync(64, 64, rgba);
  for (const reverse of [true, false]) {
    const files = {
      [src + '.png']: raisedCow(), [src + '_mers.png']: raw,
      [src + '.texture_set.json']: json({ format_version: '1.21.30', 'minecraft:texture_set': { color: 'cow_v2', [key]: 'cow_v2_mers' } }),
    };
    const { out } = await run('be', '1.26.70', '1.20.0', files, true, false, reverse);
    expect(out['packbridge-originals/' + src + '_mers.png']).toEqual(raw);
    const at = (11 * 64 + 7) * 4;
    expect([...decodePngToRgbaSync(out[dst + '_mers.png'])!.rgba.subarray(at, at + 12)])
      .toEqual([21, 52, 77, 20, 0, 88, 92, 54, 0, 100, 180, 128]);
    for (const value of [[17, 26, 41, 17], [99, 26, 41, 98]]) {
      const uniform = await run('be', '1.26.70', '1.18.0', {
        [src + '.png']: raisedCow(),
        [src + '.texture_set.json']: json({ format_version: '1.21.30', 'minecraft:texture_set': { color: 'cow_v2', [key]: value } }),
      }, true, true, reverse);
      const data = JSON.parse(strFromU8(uniform.out[dst + '.texture_set.json']))['minecraft:texture_set'];
      expect(data).toEqual({ color: 'cow', [mer]: [value[0] === 17 ? 0 : 99, 26, 41] });
    }
  }
});

it('keeps cow sets together when a nonstandard reference, channel or version prevents a safe projection', async () => {
  const src = cowsBE + 'cow_v2', color = 'cow_v2';
  const key = 'metalness_emissive_roughness_subsurface';
  for (const [format, fields] of [
    ['1.16.100', { [key]: 'cow_v2_mers' }], ['future', {}],
    ['1.21.30', { normal: 'cow_v2_normal', heightmap: 20 }],
    ['1.21.30', { [key]: 'cow_v2_mers', metalness_emissive_roughness: [2, 34, 10] }],
    ['1.21.30', { [key]: [15, 11, 3] }], ['1.21.30', { [key]: 'cow_v2_normal' }],
    ['1.21.30', { [key]: 'shared' }], ['1.21.30', { extension_layer: 'shared' }],
  ] as const) {
    const files = {
      [src + '.png']: raisedCow(), [src + '_mers.png']: raisedCow(1, 'material'), [src + '_normal.png']: raisedCow(1, 'material'),
      [src + '.texture_set.json']: json({ format_version: format, 'minecraft:texture_set': { color, ...fields } }),
    };
    const { out, report } = await run('be', '1.26.50', '1.18.0', files, true, true);
    for (const [p, v] of Object.entries(files)) expect(out[p]).toEqual(v);
    expect(out[cowsBE + 'cow.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === src + '.png')?.warning).toBe(true);
  }
});

it('keeps the single-channel Bedrock flat cow heightmap at the same density', async () => {
  const src = cowsBE + 'cow_v2', dst = cowsBE + 'cow';
  const pix = new Uint8Array(64 * 64);
  pix[34 * 64 + 2] = 84;
  const { out } = await run('be', '1.26.70', '1.20.0', {
    [src + '.png']: raisedCow(),
    [src + '_heightmap.png']: encodeGrayscaleToPngSync(64, 64, pix),
    [src + '.texture_set.json']: json({ format_version: '1.16.100', 'minecraft:texture_set': { color: 'cow_v2', heightmap: 'cow_v2_heightmap' } }),
  }, true, true);
  const image = out[dst + '_heightmap.png'];
  expect(image[25]).toBe(0);
  expect(decodePngToRgbaSync(image)!.rgba[(11 * 64 + 7) * 4]).toBe(84);
});

it('validates each cow material field and takes the MER(S) role from its actual reference', async () => {
  const from = cowsBE + 'cow_v2', to = cowsBE + 'cow', key = 'metalness_emissive_roughness_subsurface';
  const layer = from + '.texture_set.json', frame = raisedCow();
  const texture = (fields: object) => json({ format_version: '1.21.30', 'minecraft:texture_set': { color: 'cow_v2', ...fields } });
  for (const extra of [{ normal: [] }, { normal: '#aa2288' }, { heightmap: 260 }, { metalness_emissive_roughness: [0, 47] }]) {
    const { out, report } = await run('be', '1.26.50', '1.18.0', { [from + '.png']: frame, [layer]: texture(extra) }, true);
    expect(out[from + '.png']).toEqual(frame);
    expect(out[to + '.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === layer)?.warning).toBe(true);
  }
  for (const reverse of [false, true]) {
    const { out } = await run('be', '1.26.70', '1.20.0', {
      [from + '.png']: frame, [from + '_mer.png']: raisedCow(1, 'material'),
      [layer]: texture({ [key]: './cow_v2_mer.png' }),
    }, true, true, reverse);
    const settings = JSON.parse(strFromU8(out[to + '.texture_set.json']))['minecraft:texture_set'];
    expect(settings).toEqual({ color: 'cow', metalness_emissive_roughness: './cow_mer.png' });
    const at = (11 * 64 + 7) * 4;
    expect([...decodePngToRgbaSync(out[to + '_mer.png'])!.rgba.slice(at, at + 4)]).toEqual([0, 34, 92, 36]);
  }
});

it('keeps the cow color with an unsupported companion on a color-only target', async () => {
  const from = cowsBE + 'cow_v2', to = cowsBE + 'cow';
  const height = raisedCow(2, 'material');
  const { out, report } = await run('be', '1.26.50', '1.14.0', { [from + '.png']: raisedCow(), [from + '_heightmap.png']: height }, true);
  expect(decodePngToRgbaSync(out[to + '.png'])!.height).toBe(32);
  expect(out['packbridge-originals/' + from + '_heightmap.png']).toEqual(height);
  expect(report.details.find(d => d.filename.endsWith('_heightmap.png'))).toMatchObject({ status: 'skipped', warning: true });
});

it('keeps cow references unverified for undocumented releases without inventing an older destination', async () => {
  for (const [s, t] of [['1.26.70', '1.17.0'], ['1.26.71', '1.19.0'], ['1.26.60', '1.26.71']]) {
    const src = cowsBE + 'cow_v2.png', pixels = raisedCow();
    const { out, report } = await run('be', s, t, { [src]: pixels }, true);
    expect(out[src]).toEqual(pixels);
    expect(report.details.find(d => d.filename === src)?.reason).toMatch(/unavailable|unverified/);
  }
});

it('does not turn an inactive brown coat in Bedrock 1.12 into a live mushroom cow', async () => {
  const src = cowsBE + 'brown_mooshroom.png';
  for (const t of ['1.14.0', '1.17.0', '1.21.50', '1.26.70', '1.26.71']) {
    const { out, report } = await run('be', '1.12.0', t, { [src]: png, [cowsBE + 'mooshroom.png']: alt }, true);
    expect(out['packbridge-originals/' + src]).toEqual(png);
    expect(out[src]).toBeUndefined();
    expect(report.details.find(d => d.filename === src)?.reason).toMatch(/inactive.*brown/i);
  }
});

const magmaMer = 'metalness_emissive_roughness';
const magmaMers = magmaMer + '_subsurface';

function magmaSet(base: string, layers: object) {
  return json({ format_version: '1.21.30', 'minecraft:texture_set': { color: base.split('/').pop(), ...layers } });
}

// Slices 0 and 1 share old (8,1). Compare the values the destination
// actually reads, even if the source format has extra channels.
it.each(['1.21.50', '1.26.70'])('projects the active magma material from %s before comparing shared texels', async source => {
  const base = source === '1.21.50' ? cube : modernCube;
  for (const reverse of [false, true]) {
    const color = encodeRgbaToTgaSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(86));
    const pixels = new Uint8Array(64 ** 2 * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set([56, 96, 48, 56], i);
    pixels.set([23, 96, 48, 170], (9 * 64 + 8) * 4);
    pixels.set([23, 81, 14, 22], (8 * 64 + 7) * 4);
    const packed = encodeRgbaToTgaSync(64, 64, pixels);
    const set = magmaSet(base, { [magmaMers]: base + '_mers' });
    const files = { [base + '.tga']: color, [base + '_mers.tga']: packed, [base + '.texture_set.json']: set,
      'textures/textures_list.json': json([base, base + '_mers.tga']) };
    const { out, report } = await run('be', source, '1.21.0', files, true, true, reverse);
    expect(decodeTgaToRgba(out[cube + '.tga'])?.height).toBe(32);
    const dst = decodeTgaToRgba(out[cube + '_mers.tga'])!;
    expect(dst.height).toBe(32);
    for (const [x, y, r, g, b] of [[8, 1, 0, 96, 48], [7, 8, 23, 81, 14]]) {
      const p = (64 * y + x) * 4;
      expect([...dst.rgba.subarray(p, p + 3)]).toEqual([r, g, b]);
    }
    expect(JSON.parse(strFromU8(out[cube + '.texture_set.json']))).toEqual({
      format_version: '1.16.100', 'minecraft:texture_set': { color: 'magmacube', [magmaMer]: cube + '_mers' },
    });
    expect(out['packbridge-originals/' + base + '.texture_set.json']).toEqual(set);
    expect(out['packbridge-originals/' + base + '_mers.tga']).toEqual(packed);
    expect(report.details.filter(d => d.filename === base + '.texture_set.json')).toMatchObject([
      { warning: true, reason: expect.stringMatching(/subsurface/i) },
    ]);
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([cube, cube + '_mers.tga']);
  }
});

it.each(['1.12.0', '1.14.0', '1.16.0'])('keeps magma color and archives irrelevant maps before Bedrock texture sets, %s', async target => {
  for (const reverse of [false, true]) {
    const color = encodeRgbaToPngSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(159));
    const pixels = new Uint8Array(64 ** 2 * 4);
    pixels.set([91, 78, 99, 17], (9 * 64 + 8) * 4);
    const map = encodeRgbaToPngSync(64, 64, pixels);
    const set = magmaSet(cube, { [magmaMers]: 'magmacube_mers' });
    const { out, report } = await run('be', '1.21.50', target, {
      [cube + '.png']: color, [cube + '_mers.png']: map, [cube + '.texture_set.json']: set,
      'textures/textures_list.json': json([cube, cube + '_mers']),
    }, false, false, reverse);
    const active = decodePngToRgbaSync(out[cube + '.png'])!;
    expect([active.height, active.rgba[(64 + 8) * 4 + 3]]).toEqual([32, 159]);
    for (const [suffix, original] of [['_mers.png', map], ['.texture_set.json', set]] as const) {
      expect(out[cube + suffix]).toBeUndefined();
      expect(out['packbridge-originals/' + cube + suffix]).toEqual(original);
      expect(report.details.filter(d => d.filename === cube + suffix)).toMatchObject([
        { warning: true, status: 'skipped', reason: expect.stringMatching(/1\.16\.100/) },
      ]);
    }
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([cube]);
  }
});

it('preserves single-channel magma height and handles uniform MERS without altering normals or albedo', async () => {
  const sheet = encodeRgbaToPngSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(91));
  const height = encodeGrayscaleToPngSync(64, 64, new Uint8Array(64 ** 2).fill(43));
  const { out } = await run('be', '1.26.70', '1.18.0', {
    [modernCube + '.png']: sheet, [modernCube + '_heightmap.png']: height,
    [modernCube + '.texture_set.json']: magmaSet(modernCube, { heightmap: 'magmacube_v2_heightmap', [magmaMers]: [30, 57, 4, 31] }),
  }, false, true);
  expect(out[cube + '_heightmap.png'][25]).toBe(0);
  expect(decodePngToRgbaSync(out[cube + '_heightmap.png'])!.rgba[(64 + 8) * 4]).toBe(43);
  expect(JSON.parse(strFromU8(out[cube + '.texture_set.json']))['minecraft:texture_set']).toEqual({
    color: 'magmacube', heightmap: 'magmacube_heightmap', [magmaMer]: [0, 57, 4],
  });
});

it('archives a verified square magma conflict instead of enabling it under the identical old slot', async () => {
  const pixels = new Uint8Array(64 ** 2 * 4).fill(88);
  pixels[(9 * 64 + 8) * 4 + 3] = 201;
  const body = encodeRgbaToPngSync(64, 64, pixels);
  const { out, report } = await run('be', '1.21.50', '1.21.0', {
    [cube + '.png']: body, 'textures/blocks/stone.png': png, 'textures/textures_list.json': json([cube, 'textures/blocks/stone']),
  });
  expect(out[cube + '.png']).toBeUndefined();
  expect(out['packbridge-originals/' + cube + '.png']).toEqual(body);
  expect(report.details.find(d => d.filename === cube + '.png')).toMatchObject({
    status: 'skipped', warning: true, reason: expect.stringMatching(/shared texel/i),
  });
  expect(out['textures/blocks/stone.png']).toEqual(png);
  expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual(['textures/blocks/stone']);
});

it.each(['normal', 'metalness_emissive_roughness'])('uses only the three sampled magma %s channels at shared cells', async layer => {
  const body = encodeRgbaToPngSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(141));
  const rgba = new Uint8Array(64 ** 2 * 4).fill(127);
  rgba[(9 * 64 + 8) * 4 + 3] = 82;
  const field = layer === 'normal' ? '_normal' : '_mer';
  const map = encodeRgbaToPngSync(64, 64, rgba);
  const { out } = await run('be', '1.21.50', '1.21.0', {
    [cube + '.png']: body, [cube + field + '.png']: map,
    [cube + '.texture_set.json']: magmaSet(cube, { [layer]: 'magmacube' + field }),
    'textures/blocks/stone.png': png,
  });
  const result = decodePngToRgbaSync(out[cube + field + '.png'])!;
  expect(result.height).toBe(32);
  expect([...result.rgba.slice(288, 291)]).toEqual([127, 127, 127]);
  expect(out['packbridge-originals/' + cube + field + '.png']).toEqual(map);
});

it.each([cube, modernCube])('retains independent magma color and normal if one material is missing or unrepresentable, %s', async base => {
  const label = base.split('/').pop()!;
  const color = encodeRgbaToTgaSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(199));
  const normal = encodeRgbaToPngSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(113));
  const map = new Uint8Array(64 ** 2 * 4).fill(100);
  map[(9 * 64 + 8) * 4 + 1] = 11;
  const set = magmaSet(base, { normal: label + '_normal', [magmaMers]: label + '_mers' });
  for (const original of [encodeRgbaToPngSync(64, 64, map), encodeRgbaToPngSync(64, 32, map.slice(0, map.length / 2)), undefined]) {
    for (const reverse of [false, true]) {
      const { out, report } = await run('be', base === cube ? '1.21.50' : '1.26.70', '1.20.0', {
        [base + '.tga']: color, [base + '_normal.png']: normal, [base + '.texture_set.json']: set,
        ...(original && { [base + '_mers.png']: original }),
        'textures/textures_list.json': json([base, base + '_normal', ...(original ? [base + '_mers'] : [])]),
        'textures/blocks/stone.png': png,
      }, true, false, reverse);
      expect(decodeTgaToRgba(out[cube + '.tga'])?.height).toBe(32);
      expect(decodePngToRgbaSync(out[cube + '_normal.png'])!.rgba[288]).toBe(113);
      expect(out[cube + '_mers.png']).toBeUndefined();
      expect(out['packbridge-originals/' + base + '.texture_set.json']).toEqual(set);
      expect(JSON.parse(strFromU8(out[cube + '.texture_set.json']))).toEqual({
        format_version: '1.16.100', 'minecraft:texture_set': { color: 'magmacube', normal: 'magmacube_normal' },
      });
      expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([cube, cube + '_normal']);
      if (original) {
        expect(out['packbridge-originals/' + base + '_mers.png']).toEqual(original);
        expect(report.details.filter(d => d.filename === base + '_mers.png')).toMatchObject([
          { status: 'skipped', warning: true, reason: expect.stringMatching(/shared texel|size/i) },
        ]);
      } else expect(report.details.find(d => d.filename === base + '.texture_set.json')?.reason).toMatch(/missing/i);
    }
  }
});

it('does not activate a dormant old sheet when the real magma color conflicts or is absent', async () => {
  const old = encodeRgbaToTgaSync(64, 32, new Uint8Array(64 * 32 * 4).fill(73));
  const pixels = new Uint8Array(64 ** 2 * 4).fill(93);
  pixels[(9 * 64 + 8) * 4] = 101;
  const active = encodeRgbaToTgaSync(64, 64, pixels);
  for (const present of [false, true]) {
    const { out, report } = await run('be', '1.26.70', '1.21.0', {
      [cube + '.tga']: old, ...(present && { [modernCube + '.tga']: active }), 'textures/blocks/stone.png': png,
    }, true);
    expect(out[cube + '.tga']).toBeUndefined();
    expect(out['packbridge-originals/' + cube + '.tga']).toEqual(old);
    if (present) expect(out['packbridge-originals/' + modernCube + '.tga']).toEqual(active);
    expect(report.details.find(d => d.filename === cube + '.tga')).toMatchObject({ status: 'skipped', warning: true });
  }
});

it('checks magma material support even when the old shape, name and color stay identical', async () => {
  const skin = encodeRgbaToTgaSync(64, 32, new Uint8Array(64 * 32 * 4).fill(117));
  const normal = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(102));
  const set = json({ format_version: '1.16.100', 'minecraft:texture_set': { color: 'magmacube', normal: 'magmacube_normal' } });
  const files = { [cube + '.tga']: skin, [cube + '_normal.png']: normal, [cube + '.texture_set.json']: set };
  for (const target of ['1.16.0', '1.18.0', '1.20.0']) {
    const { out, report } = await run('be', '1.20.0', target, files);
    expect(out[cube + '.tga']).toEqual(skin);
    for (const name of [cube + '_normal.png', cube + '.texture_set.json']) {
      if (target === '1.16.0') {
        expect(out[name]).toBeUndefined();
        expect(out['packbridge-originals/' + name]).toEqual(files[name]);
        expect(report.details.find(d => d.filename === name)?.reason).toMatch(/1\.16\.100/);
      } else expect(out[name]).toEqual(files[name]);
    }
  }
});

it.each([
  ['1.21.50', '1.26.50', cube, modernCube],
  ['1.26.60', '1.21.50', modernCube, cube],
])('does not turn an inactive name into the displayed magma color on %s → %s', async (source, target, from, to) => {
  const active = encodeRgbaToTgaSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(82));
  const unused = encodeRgbaToTgaSync(64, 32, new Uint8Array(64 * 32 * 4).fill(142));
  for (const order of [false, true]) {
    for (const extra of [{}, { [from + '_normal.png']: png }, { [from + '.tga']: active }]) {
      const { out, report } = await run('be', source, target, {
        [to + '.tga']: unused, ...extra, 'textures/blocks/stone.png': png,
      }, true, true, order);
      const isPresent = from + '.tga' in extra;
      expect(out[to + '.tga']).toEqual(isPresent ? active : undefined);
      expect(out['packbridge-originals/' + to + '.tga']).toEqual(unused);
      expect(report.details.filter(d => d.filename === to + '.tga')).toMatchObject([
        { status: 'skipped', warning: true, reason: expect.stringMatching(isPresent ? /primary/i : /inactive/i) },
      ]);
    }
    const { out } = await run('be', source, target, {
      [to + '.tga']: unused,
      'entity/other.entity.json': json({ 'minecraft:client_entity': { description: {
        identifier: 'custom:other', textures: { default: to },
      } } }),
    }, true, true, order);
    expect(out[to + '.tga']).toEqual(unused);
  }
});

it.each([
  ['1.21.50', '1.21.0', cube, cube, 64, 32],
  ['1.26.70', '1.21.0', modernCube, cube, 64, 32],
  ['1.21.0', '1.26.70', cube, modernCube, 32, 64],
  ['1.21.0', '1.16.0', cube, cube, 32, 32],
] as const)('projects magma texture sets inside each subpack, %s → %s', async (source, target, from, to, h, height) => {
  const files: Record<string, Uint8Array> = {};
  const layers = ['', 'subpacks/hi/', 'subpacks/lo/'];
  for (const [i, prefix] of layers.entries()) {
    const path = prefix + from;
    const ref = i === 1 ? from : from.split('/').pop()!;
    const color = new Uint8Array(64 * h * 4).fill(43 + i);
    color.set([91 + i, 12, 67, 121], (h === 64 ? 40 * 64 + 28 : 16 * 64 + 4) * 4);
    files[path + '.png'] = encodeRgbaToPngSync(64, h, color);
    if (i !== 2) files[path + '_normal.tga'] = encodeRgbaToTgaSync(64, h, color);
    files[path + '.texture_set.json'] = json({ format_version: h === 64 ? '1.21.30' : '1.16.100',
      'minecraft:texture_set': { color: ref + '.png', normal: ref + '_normal.tga' } });
    files[prefix + 'textures/textures_list.json'] = json([from, ...(i !== 2 ? [from + '_normal'] : [])]);
  }
  for (const reverse of [false, true]) {
    const { out, report } = await run('be', source, target, files, reverse, !reverse, reverse);
    for (const [i, prefix] of layers.entries()) {
      const dst = prefix + to;
      const skin = decodePngToRgbaSync(out[dst + '.png'])!;
      expect(skin.height).toBe(height);
      const at = (height === 64 ? 40 * 64 + 28 : 16 * 64 + 4) * 4;
      expect([...skin.rgba.slice(at, at + 4)]).toEqual([91 + i, 12, 67, 121]);
      const beforeSets = target === '1.16.0';
      const set = out[dst + '.texture_set.json'];
      const normal = out[dst + '_normal.tga'];
      expect(JSON.parse(strFromU8(out[prefix + 'textures/textures_list.json']))).toEqual(
        [to, ...(!beforeSets && i !== 2 ? [to + '_normal'] : [])]);
      if (beforeSets) {
        expect(set || normal).toBeUndefined();
        expect(out['packbridge-originals/' + prefix + from + '.texture_set.json']).toEqual(files[prefix + from + '.texture_set.json']);
      } else {
        const fields = JSON.parse(strFromU8(set))['minecraft:texture_set'];
        const role = i === 1 ? to : to.split('/').pop()!;
        expect(fields.color).toBe(role + '.png');
        if (i === 2) {
          expect(normal || fields.normal).toBeUndefined();
          expect(report.details.find(d => d.filename === prefix + from + '.texture_set.json')?.reason).toMatch(/missing/i);
        } else {
          expect(fields.normal).toBe(role + '_normal.tga');
          expect(decodeTgaToRgba(normal)!.rgba[at]).toBe(91 + i);
        }
      }
    }
  }
});

it('keeps the magma color when only a local normal is ambiguous or unavailable', async () => {
  const dir = 'subpacks/hi/', base = dir + cube, list = dir + 'textures/textures_list.json';
  const png = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(117));
  const tga = encodeRgbaToTgaSync(64, 64, new Uint8Array(64 * 64 * 4).fill(211));
  for (const ref of ['magmacube_normal', 'magmacube_normal.png', 'magmacube_normal.tga']) {
    for (const reverse of [false, true]) {
      const set = base + '.texture_set.json', normal = base + '_normal';
      const files: Record<string, Uint8Array> = { [base + '.png']: png, [normal + '.png']: png, [set]: magmaSet(cube, { normal: ref }),
        ...(ref.endsWith('.tga') ? {} : { [normal + '.tga']: tga }), [list]: json([cube, cube + '_normal']),
        'textures/blocks/stone.png': alt };
      const { out, report } = await run('be', '1.21.50', '1.21.0', files, true, true, reverse);
      const selected = ref.endsWith('.png');
      expect(out[base + '.png']).toBeDefined();
      expect(decodePngToRgbaSync(out[base + '.png'])?.height).toBe(32);
      expect(JSON.parse(strFromU8(out[set]))['minecraft:texture_set'].normal).toBe(selected ? ref : undefined);
      expect(JSON.parse(strFromU8(out[list]))).toEqual(selected ? [cube, cube + '_normal'] : [cube]);
      if (selected) expect(decodePngToRgbaSync(out[normal + '.png'])?.height).toBe(32);
      for (const name of Object.keys(files).filter(k => k.startsWith(normal) && (!selected || k.endsWith('.tga')))) {
        expect(out[name]).toBeUndefined();
        expect(out['packbridge-originals/' + name]).toEqual(files[name]);
        expect(report.details.filter(d => d.filename === name)).toMatchObject([{ status: 'skipped', warning: true }]);
      }
    }
  }
});

it('keeps a bad local magma reference from disabling siblings or binding an incompatible sheet', async () => {
  const sheet = encodeRgbaToPngSync(64, 64, new Uint8Array(64 ** 2 * 4).fill(157));
  const other = 'subpacks/other/' + cube;
  const files = {
    [cube + '.png']: sheet, [other + '.png']: sheet,
    [other + '.texture_set.json']: magmaSet(cube, { normal: 'external' }),
    'subpacks/other/textures/entity/slime/external.png': png,
  };
  for (const reverse of [false, true]) {
    const { out, report } = await run('be', '1.21.50', '1.21.0', files, true, true, reverse);
    expect(decodePngToRgbaSync(out[cube + '.png'])!.height).toBe(32);
    expect(report.details.find(d => d.filename === other + '.texture_set.json')?.warning).toBe(true);
    expect(out['subpacks/other/textures/entity/slime/external.png']).toEqual(png);
    expect(out[other + '.png']).toBeUndefined();
    expect(out['packbridge-originals/' + other + '.png']).toEqual(sheet);
  }
});

it.each([false, true, null])('isolates every dormant 1.12 brown coat before format selection, model=%s', async model => {
  const brown = cowsBE + 'brown_mooshroom', ordinary = cowsBE + 'cow.png';
  const inactive = { [brown + '.png']: png, [brown + '.tga']: tga, [brown + '_normal.png']: alt };
  for (const reverse of [true, false]) {
    const files = { ...inactive, [ordinary]: alt, 'textures/textures_list.json': json([brown, ordinary]) };
    const { out, report } = await run('be', '1.12.0', '1.21.50', files, model, reverse, reverse);
    for (const [path, bytes] of Object.entries(inactive)) {
      expect(out[path]).toBeUndefined();
      expect(out['packbridge-originals/' + path]).toEqual(bytes);
      expect(report.details.filter(d => d.filename === path)).toMatchObject([
        { status: 'skipped', warning: true, reason: expect.stringMatching(/Inactive brown/) },
      ]);
    }
    expect(out[ordinary]).toEqual(alt);
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual([ordinary]);
    const bound = await run('be', '1.12.0', '1.21.50', {
      ...files, 'entity/custom.entity.json': json({ 'minecraft:client_entity': {
        description: { identifier: 'custom:brown', textures: { default: brown } },
      } }),
    }, model);
    expect(bound.out[brown + '.png']).toEqual(png);
    expect(bound.report.details.find(d => d.filename === brown + '.png')?.warning).toBe(true);
    const active = await run('be', '1.14.0', '1.21.50', files, model);
    expect(active.out[brown + '.png']).toEqual(png);
  }
});

it('distinguishes a magma geometry from a texture consumer, including subpacks and both names', async () => {
  const other = 'subpacks/other/';
  const descriptor = (value: string) => json({ 'minecraft:client_entity': { description: {
    identifier: 'minecraft:magma_cube', textures: { default: value }, geometry: { default: newId },
  } } });
  const file = 'entity/magma_cube.entity.json';
  for (const order of [true, false]) {
    for (const extra of [{}, { [file]: descriptor(modernCube) },
      { [file]: descriptor(modernCube), [modernCube + '.png']: alt }, { [other + file]: descriptor(cube) }]) {
      const { out, report } = await run('be', '1.26.70', '1.21.50', {
        [newGeo]: probeGeometry(newId), [cube + '.png']: png, ...extra,
        [other + cube + '.png']: alt, ['subpacks/hi/' + cube + '.png']: png,
        'textures/blocks/stone.png': png,
      }, true, true, order);
      const keepOther = other + file in extra;
      for (const prefix of ['', 'subpacks/hi/', other]) {
        const path = prefix + cube + '.png';
        if (keepOther && prefix === other) {
          expect(out[path]).toEqual(alt);
          expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
        } else {
          expect(out[path]).toBeUndefined();
          expect(out['packbridge-originals/' + path]).toEqual(prefix === other ? alt : png);
        }
      }
    }
    const { out } = await run('be', '1.26.70', '1.21.50', {
      [newGeo]: probeGeometry(newId), [file]: descriptor(cube), [cube + '.png']: png,
    }, true, false, order);
    expect(out[cube + '.png']).toEqual(png);
  }
});

it('does not inherit a fallback reader in another subpack', async () => {
  const skin = cube + '.png', other = 'subpacks/hi/' + skin;
  const { out, report } = await run('be', '1.26.70', '1.21.50', {
    [skin]: png, [other]: alt, 'subpacks/lo/entity/custom.entity.json': json({ 'minecraft:client_entity': {
      description: { identifier: 'demo:custom', textures: { default: cube } },
    } }),
  }, true);
  expect(out[skin]).toEqual(png);
  expect(report.details.find(d => d.filename === skin)?.warning).toBe(true);
  expect(out[other]).toBeUndefined();
  expect(out['packbridge-originals/' + other]).toEqual(alt);
});

it('archives orphaned magma companions on pre-texture-set targets, even without local color', async () => {
  const path = 'subpacks/hi/' + cube;
  const data = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(118));
  const companions = {
    [path + '.texture_set.json']: json({ format_version: '1.16.100', 'minecraft:texture_set': {
      color: 'magmacube', normal: 'magmacube_normal',
    } }),
    [path + '_normal.png']: data,
  };
  const { out, report } = await run('be', '1.21.0', '1.16.0', { ...companions, [cube + '.png']: data });
  expect(out[cube + '.png']).toEqual(data);
  for (const [file, bytes] of Object.entries(companions)) {
    expect(out[file]).toBeUndefined();
    expect(out['packbridge-originals/' + file]).toEqual(bytes);
    expect(report.details.find(d => d.filename === file)?.reason).toMatch(/1\.16\.100/);
  }
});
