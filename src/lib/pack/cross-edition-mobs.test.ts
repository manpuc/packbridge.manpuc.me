import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodeImageToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import { JAVA_VERSIONS } from './versions';

const je = 'assets/minecraft/textures/entity/';
const be = 'textures/entity/';
const json = (value: unknown) => strToU8(JSON.stringify(value));
type Files = Record<string, Uint8Array>;
type Settings = { java?: string; bedrock?: string; beta?: boolean | null; pbr?: boolean; auto?: boolean };

async function convert(toBedrock: boolean, files: Files,
  { java = '26.4.0', bedrock = '1.26.70', beta = true, pbr = true, auto = false }: Settings = {}) {
  const format = JAVA_VERSIONS.find(v => v.id === java)!.packFormat;
  const input = toBedrock
    ? { ...files, 'pack.mcmeta': json({ pack: { pack_format: format, description: 'test' } }) }
    : { ...files, 'manifest.json': json({ format_version: 2, header: { name: 'test', min_engine_version: bedrock.split('.').map(Number) } }) };
  const { buffer, report } = await convertBuffer(zipSync(input, { level: 0 }).slice().buffer, 'test.zip', {
    direction: toBedrock ? 'java-to-bedrock' : 'bedrock-to-java',
    javaVersionId: java, bedrockVersionId: bedrock,
    ...(!auto && (toBedrock ? { sourceJavaVersionId: java } : { sourceBedrockVersionId: bedrock })),
    ...(beta !== null && { enableModelConversion: beta }),
    enableGuiConversion: false, enablePbrConversion: pbr, enableAudioReencode: false,
  });
  const out = unzipSync(buffer);
  expect(report.errorCount).toBe(0);
  if (toBedrock && out['textures/textures_list.json']) {
    expect(JSON.parse(strFromU8(out['textures/textures_list.json']))).toEqual(
      Object.keys(out).filter(p => /^textures\/.*\.(png|tga)$/.test(p)).sort());
  }
  return { out, report };
}

function sheet(w: number, h: number, tag: number, alpha: number | ((x: number, y: number) => number) = 255, tga = false) {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = Math.floor(i / w);
    rgba[i * 4] = tag + (x >> 8) + 8 * (y >> 8);
    rgba[i * 4 + 1] = x;
    rgba[i * 4 + 2] = y;
    rgba[i * 4 + 3] = typeof alpha === 'number' ? alpha : alpha(x, y);
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(w, h, rgba);
}

function same(out: Files, path: string, expected: Uint8Array) {
  expect(out[path] !== undefined, path).toBe(true);
  const image = decodeImageToRgbaSync(out[path])!;
  const source = decodeImageToRgbaSync(expected)!;
  expect([image.width, image.height]).toEqual([source.width, source.height]);
  expect(Buffer.from(image.rgba).equals(Buffer.from(source.rgba)), path).toBe(true);
}

function orders(files: Files) {
  return [files, Object.fromEntries(Object.entries(files).reverse())];
}

it('limits unverified model warnings to entity textures, including when a sound has the same folder name', async () => {
  const sound = 'assets/minecraft/sounds/entity/cow/milk1.ogg';
  const texture = je + 'cow/cow.png';
  const input = { [sound]: strToU8('synthetic'), [texture]: sheet(64, 32, 69) };
  const { report } = await convert(true, input, { java: '1.21.4', bedrock: '1.19.0' });
  expect(report.details.find(d => d.filename === texture)?.warning).toBe(true);
  const audio = report.details.find(d => d.filename === sound);
  expect(audio?.status).toBe('converted');
  expect(audio?.reason ?? '').not.toMatch(/renderer|UV/);
});

it('uses the target book and oak sign references, including the shared Java format 4', async () => {
  const book = sheet(64, 32, 30), sign = sheet(64, 32, 42);
  for (const java of ['1.12.2', '1.13.0', '1.14.0', '1.21.11', '26.1.0']) {
    const js = je + (['1.12.2', '1.13.0'].includes(java) ? 'sign' : 'signs/oak');
    const jb = je + (java === '26.1.0' ? 'enchantment/' : '') + 'enchanting_table_book';
    const bs = be + 'sign', bb = be + 'enchanting_table_book';
    for (const [s, b, os, ob] of [[js, jb, bs, bb], [bs, bb, js, jb]]) {
      const { out } = await convert(s === js, { [s + '.png']: sign, [b + '.png']: book }, { java, beta: false });
      same(out, os + '.png', sign);
      same(out, ob + '.png', book);
    }
  }
});

it('treats double_normal as a chest color and keeps its actual normal map separate', async () => {
  const b = be + 'chest/double_normal', j = je + 'chest/normal_double';
  const chest = sheet(128, 64, 19, (x, y) => (x + y) & 255);
  const normal = sheet(128, 64, 170);
  const files = { [b + '.png']: chest, [b + '_normal.png']: normal,
    [b + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'double_normal', normal: 'double_normal_normal' } }) };
  for (const pbr of [false, true]) {
    for (const input of orders(files)) {
      const { out } = await convert(false, input, { java: '1.12.2', beta: null, pbr });
      same(out, j + '.png', chest);
      expect(!!out[j + '_n.png']).toBe(pbr);
      expect(out[je + 'chest/double_n.png']).toBeUndefined();
    }
    const { out } = await convert(true, { [j + '.png']: chest }, { java: '1.14.0', beta: false, pbr });
    same(out, b + '.png', chest);
  }
  const { report } = await convert(false, { [b + '.png']: chest }, { java: '1.15.0' });
  expect(report.details.find(d => d.filename === b + '.png')?.warning).toBe(true);
});

const direct = [
  ['bear/polarbear', 'polar_bear', 128, 64],
  ['bear/polarbear_baby', 'polar_bear/polar_bear_baby', 64, 64],
  ['snow_golem/snow_golem', 'snow_golem', 64, 64],
  ['wandering_trader/wandering_trader', 'wandering_trader', 64, 64],
  ['squid/glow_squid', 'glow_squid/glow_squid', 64, 32],
  ['squid/glow_squid_baby', 'glow_squid/glow_squid_baby', 32, 32],
] as const;

for (const forward of [true, false]) {
  it('resolves the shared slime and armor slot without losing translucency, JE source=' + forward, async () => {
    const stem = (forward ? je : be) + 'slime/';
    const target = (forward ? be : je) + 'slime/slime.png';
    const canonical = sheet(128, 64, 25, (x, y) => [0, 180, 255][(x + y) % 3]);
    const variant = sheet(16, 8, 92, 180);
    const alternate = stem + 'Slime.PNG';
    const { out } = await convert(forward, { [alternate]: variant });
    same(out, target, variant);
    for (const files of orders({
      [alternate]: variant, [stem + 'slime.png']: canonical, [stem + 'slime.tga']: sheet(64, 32, 30, 222, true),
    })) {
      const { out, report } = await convert(forward, files);
      expect(Object.keys(out).filter(path => path.includes('/entity/') && !path.endsWith('/'))).toEqual([target]);
      same(out, target, canonical);
      expect(report.details.find(d => d.filename === alternate)).toMatchObject({ status: 'skipped', warning: true });
    }
    if (!forward) same((await convert(false, { [stem + 'slime.tga']: sheet(64, 32, 39, 180, true) })).out,
      target, sheet(64, 32, 39, 180));
  });

  it.each([1, 2, 3, 4, 8, 16])('keeps rectangular sheet coordinates and material masks at %ix, JE source=' + forward, async scale => {
    const files: Files = {}, expected: Files = {};
    for (const [i, [java, bedrock, w, h]] of direct.entries()) {
      const glow = bedrock.startsWith('glow_squid/');
      const a = je + java + '.png', b = be + bedrock + (glow ? '.tga' : '.png');
      const mask = (n: number) => (x: number, y: number) => (x + 3 * y) % 11 ? n : 0;
      const javaSheet = sheet(w * scale, h * scale, i, mask(255));
      const beSheet = sheet(w * scale, h * scale, i, mask(glow ? 90 : 255), glow);
      files[forward ? a : b] = forward ? javaSheet : beSheet;
      expected[forward ? b : a] = forward ? beSheet : javaSheet;
    }
    const { out, report } = await convert(forward, files, { auto: scale === 3 });
    for (const [path, bytes] of Object.entries(expected)) same(out, path, bytes);
    expect(report.convertedCount).toBe(direct.length + (forward ? 2 : 1)); // metadata, plus BE texture list
  }, 30000);

  it('selects the active material over obsolete names, alternate extensions and orphan maps, JE source=' + forward, async () => {
    const input = forward ? je + 'squid/glow_squid' : be + 'glow_squid/glow_squid';
    const target = forward ? be + 'glow_squid/glow_squid' : je + 'squid/glow_squid';
    const aux = forward ? '_n.png' : '_normal.png';
    const map = forward ? '_normal.png' : '_n.png';
    for (const files of orders({
      [input + '.png']: sheet(128, 64, forward ? 8 : 21),
      [input + '.tga']: sheet(128, 64, forward ? 21 : 8, 90, true),
      [input + aux]: sheet(128, 64, 62),
      [(forward ? je + 'glow_squid/glow_squid' : be + 'squid/glow_squid') + '.png']: sheet(128, 64, 80),
    })) {
      const { out, report } = await convert(forward, files);
      const destination = target + (forward ? '.tga' : '.png');
      same(out, destination, sheet(128, 64, 8, forward ? 90 : 255));
      expect(out[target + (forward ? '.png' : '.tga')]).toBeUndefined();
      expect(out[target + map]).toBeDefined();
      expect(report.details.filter(d => d.status === 'converted' && d.outputPath === destination)).toHaveLength(1);
    }
    const invalid = await convert(forward, {
      [input + '.png']: sheet(96, 48, 2),
      [input + aux]: sheet(64, 32, 3),
    });
    expect(Object.keys(invalid.out).filter(p => p.includes('glow_squid'))).toEqual([]);
    expect(invalid.report.details.filter(d => d.status === 'skipped' && d.warning)).toHaveLength(2);
  });

  it('uses separate Java and Bedrock folder boundaries, JE source=' + forward, async () => {
    for (const [java, bedrock, j, b] of [
      ['1.21.11', '1.26.70', 'snow_golem', 'polar_bear'],
      ['26.1.0', '1.21.50', 'snow_golem/snow_golem', 'polarbear'],
      ['1.14.0', '1.20.80', 'snow_golem', 'polarbear'],
      ['1.12.2', '1.26.50', 'snowman', 'polar_bear'],
      ['26.4.0', '1.26.60', 'snow_golem/snow_golem', 'polar_bear'],
    ]) {
      const input = {
        [(forward ? je + j : be + 'snow_golem') + '.png']: sheet(64, 64, 40),
        [(forward ? je + 'bear/polarbear' : be + b) + '.png']: sheet(128, 64, 50),
      };
      const { out } = await convert(forward, input, { java, bedrock });
      same(out, (forward ? be + 'snow_golem' : je + j) + '.png', sheet(64, 64, 40));
      same(out, (forward ? be + b : je + 'bear/polarbear') + '.png', sheet(128, 64, 50));
    }
  });

  it('gates model images, old names and data maps without affecting stone, JE source=' + forward, async () => {
    const files = {
      [(forward ? je + 'snowman' : be + 'polar_bear') + '.png']: sheet(64, 64, 10),
      [(forward ? je + 'phantom_eyes' : be + 'glow_squid/glow_squid_normal') + '.png']: sheet(64, 32, 11),
      [forward ? 'assets/minecraft/textures/blocks/stone.png' : 'textures/blocks/stone.png']: sheet(16, 16, 12),
    };
    for (const beta of [false, null]) {
      const { out } = await convert(forward, files, { java: '1.12.2', beta });
      expect(Object.keys(out).filter(p => p.includes('/entity/'))).toEqual([]);
      expect(Object.keys(out).some(p => p.endsWith('/stone.png'))).toBe(true);
    }
  });
}

it('reserves the eight magma slices and the inner cube for their own alpha codes', async () => {
  for (const scale of [1, 3]) {
    const n = 64 * scale;
    const mask = (x: number, y: number) => {
      const u = Math.floor(x / scale), v = Math.floor(y / scale);
      if ((v >= 40 && v < 44 && u >= 28 && u < 36) || (v >= 44 && v < 48 && u >= 24 && u < 40)) return 29;
      return v < 36 && (v % 9 === 8 || (u % 32 >= 8 && u % 32 < 24)) ? 126 : 0;
    };
    const a = sheet(n, n, 9, (x, y) => mask(x, y) ? 255 : 0);
    const b = sheet(n, n, 9, mask, true);
    for (const [java, bedrock, stem] of [['1.21.4', '1.21.50', 'magmacube'], ['26.4.0', '1.26.70', 'magmacube_v2']]) {
      const j = je + 'slime/magmacube.png', k = be + 'slime/' + stem + '.tga';
      same((await convert(true, { [j]: a }, { java, bedrock })).out, k, b);
      same((await convert(false, { [k]: b }, { java, bedrock })).out, j, a);
    }
  }
});

it('accepts separately painted material regions but rejects mixed markers inside a single region', async () => {
  for (const [src, dst, h, split, upper, lower] of [
    ['blaze', 'blaze/blaze', 32, 16, 90, 90],
    ['slime/magmacube_v2', 'slime/magmacube', 64, 40, 126, 29],
  ] as const) {
    const color = be + src + '.tga';
    const target = je + dst + '.png';
    for (const painted of [true, false]) {
      const mask = (x: number, y: number) => y < split ? (painted ? 255 : upper) : (painted ? lower : 255);
      const { out } = await convert(false, { [color]: sheet(64, h, 34, mask, true) });
      expect(out[target]).toBeDefined();
      const rgba = decodeImageToRgbaSync(out[target])!.rgba;
      for (const [x, y] of [[8, 0], h === 32 ? [2, 16] : [28, 40]]) {
        expect(Array.from(rgba.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4))).toEqual([34, x, y, 255]);
      }
    }
    const mixed = (x: number, y: number) => y >= split ? lower : y === 0 && x === 8 ? 255 : upper;
    expect((await convert(false, { [color]: sheet(64, h, 34, mixed, true) })).out[target]).toBeUndefined();
  }
});

it('composes a separate Phantom eye mask and splits the marked pixels on the reverse path', async () => {
  for (const java of ['1.21.11', '26.1.0', '26.4.0']) {
    const stem = je + (java === '1.21.11' ? 'phantom' : 'phantom/phantom');
    const eye = (x: number, y: number) => y === 6 && [5, 6, 10, 11].includes(x);
    const eyes = sheet(64, 64, 62, (x, y) => eye(x, y) ? 255 : 0);
    const bedrock = be + 'phantom.tga';
    for (const files of orders({ [stem + '.png']: sheet(64, 64, 18), [stem + '_eyes.png']: eyes })) {
      const { out, report } = await convert(true, files, { java });
      expect(out[bedrock]).toBeDefined();
      const image = decodeImageToRgbaSync(out[bedrock])!;
      expect(report.convertedCount).toBe(3);
      expect(Object.keys(out).filter(p => p.includes('phantom'))).toEqual([bedrock]);
      for (const [x, y] of [[5, 6], [11, 6], [29, 35]]) {
        const idx = 4 * (y * 64 + x);
        expect(Array.from(image.rgba.subarray(idx, idx + 4))).toEqual(eye(x, y) ? [62, x, y, 18] : [18, x, y, 255]);
      }
      const reverse = await convert(false, { [bedrock]: out[bedrock] }, { java });
      const layer = decodeImageToRgbaSync(reverse.out[stem + '_eyes.png'])!;
      const base = decodeImageToRgbaSync(reverse.out[stem + '.png'])!;
      expect(reverse.report.convertedCount).toBe(3);
      expect(layer.rgba.filter((a, i) => i % 4 === 3 && a > 0)).toHaveLength(4);
      const idx = 4 * (6 * 64 + 5);
      expect(Array.from(layer.rgba.subarray(idx, idx + 4))).toEqual([62, 5, 6, 255]);
      expect(base.rgba[idx + 3]).toBe(255);
    }
  }
});

it('respects model overrides and refuses unknown light masks', async () => {
  const stem = 'squid/glow_squid.png';
  const custom = await convert(true, {
    [je + stem]: sheet(33, 65, 28),
    'assets/minecraft/optifine/cem/glow_squid.jem': json({}),
  });
  same(custom.out, be + stem, sheet(33, 65, 28));
  expect(custom.report.details.find(d => d.filename === je + stem)?.warning).toBe(true);
  const mixed = await convert(false, {
    [be + 'glow_squid/glow_squid.tga']: sheet(64, 32, 9, x => x ? 90 : 101, true),
  });
  expect(mixed.report.details.find(d => d.filename.endsWith('.tga'))).toMatchObject({ status: 'skipped', warning: true });
});

for (const forward of [true, false]) {
  it('separates adult, baby, biome, job and level renderer slots, JE source=' + forward, async () => {
    const input: Files = {}, expected: Files = {};
    function pair(j: string, b: string) {
      const java = je + j + '.png', bedrock = be + b;
      const color = sheet(64, 64, Object.keys(input).length + 1, (x, y) => (x + y) % 5 ? 255 : 0, !forward && b.endsWith('.tga'));
      input[forward ? java : bedrock] = color;
      expected[forward ? bedrock : java] = color;
    }
    for (const id of ['villager', 'zombie_villager']) {
      const zombie = id === 'zombie_villager';
      const base = id + '2/';
      const name = zombie ? 'zombie-villager' : 'villager';
      pair(id + '/' + id, base + name + '.png');
      pair(id + '/' + id + '_baby', base + name + '_baby.png');
      for (const region of ['desert', 'jungle', 'plains', 'savanna', 'snow', 'swamp', 'taiga']) {
        pair(id + '/baby/' + region, base + 'biomes/biome_' + region + '_baby.png');
        pair(id + '/type/' + region, base + 'biomes/biome' + (zombie ? '-' + region + '-zombie' : '_' + region) + '.png');
      }
      pair(id + '/profession/mason', base + 'professions/stonemason.tga');
      pair(id + '/profession/cleric', base + 'professions/cleric.tga');
    }
    pair('villager/profession_level/diamond', 'villager2/levels/level_diamond.png');
    for (const files of orders(input)) {
      const { out, report } = await convert(forward, files);
      for (const [path, bytes] of Object.entries(expected)) {
        same(out, path, bytes);
        if (forward && path.endsWith('.tga')) expect(out[path][2]).toBe(2);
      }
      expect(report.skippedCount).toBe(0);
    }
  });

  it('keeps overlays, color variants and independent equipment at their native density, JE source=' + forward, async () => {
    const cases: [string, string, number, number][] = [
      ['skeleton/bogged_overlay', 'skeleton/bogged_clothes', 64, 32],
      ['cat/cat_british_shorthair_baby', 'cat/britishshorthair_baby', 32, 32],
      ['cat/cat_siamese_baby', 'cat/siamese_baby', 32, 32],
      ['panda/weak_panda_baby', 'panda/panda_weak_baby', 64, 64],
      ['ghast/happy_ghast_baby', 'happy_ghast/ghastling', 64, 64],
      ['horse/horse_markings_white_baby', 'horse2/baby_horse_markings_white', 64, 64],
      ['equipment/llama_body/light_gray', 'llama/decor/decor_silver', 128, 64],
      ['equipment/llama_body/trader_llama_baby', 'llama/trader_llama_baby', 64, 64],
      ['equipment/nautilus_body/copper', 'nautilus/armor/nautilus_armor_copper', 128, 128],
      ['equipment/nautilus_saddle/saddle', 'nautilus/nautilus_saddle', 128, 128],
      ['strider/strider_cold', 'strider/strider_suffocated', 64, 128],
    ];
    const input: Files = {}, expected: Files = {};
    for (const [index, [j, b, w, h]] of cases.entries()) {
      const src = forward ? je + j : be + b, dst = forward ? be + b : je + j;
      const bytes = sheet(w * 2, h * 2, index, (x, y) => (x + y) % 256, !forward);
      input[src + (forward ? '.png' : '.tga')] = bytes;
      expected[dst + '.png'] = bytes;
    }
    const { out } = await convert(forward, input);
    for (const [path, bytes] of Object.entries(expected)) same(out, path, bytes);
  });

  it('swaps only the pig saddle box nets and carries its normal map, JE source=' + forward, async () => {
    const j = je + 'equipment/pig_saddle/saddle', b = be + 'saddle_v2';
    const [src, dst] = forward ? [j, b] : [b, j];
    const normal = decodeImageToRgbaSync(sheet(192, 192, 71))!;
    for (let i = 0; i < normal.rgba.length; i += 4) normal.rgba[i + 1] = normal.rgba[i + 2];
    const files = {
      [src + '.png']: sheet(192, 192, 42),
      [src + (forward ? '_n.png' : '_normal.png')]: encodeRgbaToPngSync(192, 192, normal.rgba),
    };
    for (const order of orders(files)) {
      const { out } = await convert(forward, order);
      expect(out[be + 'saddle.png']).toBeUndefined();
      for (const ext of ['.png', forward ? '_normal.png' : '_n.png']) {
        expect(out[dst + ext]).toBeDefined();
        const img = decodeImageToRgbaSync(out[dst + ext])!;
        for (const [x, y, sourceY] of [[29, 43, 19], [31, 19, 43], [43, 10, 34], [31, 10, 10], [3, 29, 29]]) {
          const p = ((y * 3 + 1) * img.width + x * 3 + 1) * 4;
          expect(img.width).toBe(192);
          expect(img.rgba[p + (ext === '.png' ? 2 : 1)]).toBe(sourceY * 3 + 1);
        }
      }
    }
  });
}

it('never projects a baby onto an older adult or creates a free-standing map', async () => {
  const s = be + 'zombie_villager2/biomes/biome_plains_baby';
  const { out, report } = await convert(false, {
    [s + '.png']: sheet(64, 64, 23),
    [s + '_normal.png']: sheet(64, 64, 24),
    [be + 'zombie_villager2/biomes/biome-plains-zombie.png']: sheet(64, 64, 25),
  }, { java: '1.21.11' });
  same(out, je + 'zombie_villager/type/plains.png', sheet(64, 64, 25));
  expect(Object.keys(out).filter(p => /baby|_n\.png/.test(p))).toEqual([]);
  expect(report.details.find(d => d.filename === s + '.png')).toMatchObject({ status: 'skipped', warning: true });
});

const sheepSheet = be + 'sheep/sheep.tga';
const sheepBody = je + 'sheep/sheep';

// Independent face nets: the head, a leg reused four times and the torso.
function markedSheep(scale: number, skin = 2, tga = true) {
  return sheet(64 * scale, 64 * scale, 37, (px, py) => {
    const x = Math.floor(px / scale), y = Math.floor(py / scale);
    if (y < 8 && x >= 8 && x < 20 || y >= 8 && y < 14 && x < 28 ||
        y >= 16 && y < 20 && x >= 4 && x < 12 || y >= 20 && y < 32 && x < 16) return skin;
    if (y >= 8 && y < 14 && x >= 34 && x < 50 || y >= 14 && y < 30 && x >= 28 && x < 56) return 255;
    return y >= 38 && y < 44 && x < 24 ? 255 : 0;
  }, tga);
}

it.each([1, 2, 3, 4, 8, 16])('recovers adult sheep mask 2 on the head and feet, not the tint layer at %ix', async s => {
  const src = markedSheep(s);
  const { out, report } = await convert(false, { [sheepSheet]: src }, { java: s % 2 ? '1.8.0' : '26.4.0', auto: true });
  const base = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
  const expected = decodeImageToRgbaSync(markedSheep(s, 255))!.rgba.subarray(0, 64 * 32 * s * s * 4);
  expect([base.width, base.height]).toEqual([64 * s, 32 * s]);
  expect(Buffer.from(base.rgba).equals(Buffer.from(expected))).toBe(true);
  expect(report.details.some(d => d.warning && d.reason?.includes('alpha 2'))).toBe(true);
  const coat = decodeImageToRgbaSync(out[sheepBody + (s % 2 ? '_fur' : '_wool') + '.png'])!;
  expect(coat.rgba[4 * (7 * s * coat.width + s) + 3]).toBe(255);
  if (s % 2 === 0) {
    const under = decodeImageToRgbaSync(out[sheepBody + '_wool_undercoat.png'])!;
    const alpha = (x: number, y: number) => under.rgba[(y * s * under.width + x * s) * 4 + 3];
    expect([alpha(9, 9), alpha(6, 25), alpha(39, 18)]).toEqual([0, 0, 255]);
  }
});

it('does not reinterpret PNG, nonstandard adult sheep alpha or a custom sheep renderer', async () => {
  for (const [src, mask] of [
    [markedSheep(1, 2, false), 2], [markedSheep(1, 1), 1], [markedSheep(1, 4), 4],
    [sheet(64, 64, 18, 2, true), 2],
  ] as const) {
    const path = src[0] === 137 ? sheepSheet.replace('.tga', '.png') : sheepSheet;
    const { out, report } = await convert(false, { [path]: src }, { java: '1.8.0' });
    const base = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
    expect(base.rgba[4 * (9 * 64 + 9) + 3]).toBe(mask);
    expect(report.details.some(d => d.warning && /mask/i.test(d.reason ?? ''))).toBe(true);
  }
  const src = markedSheep(1);
  const { out, report } = await convert(false, { [sheepSheet]: src,
    'models/entity/test.geo.json': json({ 'geometry.sheep.sheared.v1.8': { bones: [] } }) });
  same(out, sheepBody + '.png', src);
  expect(report.details.find(d => d.filename === sheepSheet)?.warning).toBe(true);
});

it('keeps an independent baby geometry from disabling the adult sheep mask', async () => {
  const { out } = await convert(false, { [sheepSheet]: markedSheep(1),
    'models/entity/baby_sheep.geo.json': json({ 'geometry.sheep.baby': { bones: [{ name: 'custom' }] } }) });
  const body = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
  expect([body.height, body.rgba[(9 * 64 + 9) * 4 + 3]]).toEqual([32, 255]);
});

it('reads the actual sheep color format when a PNG replaces a TGA, without decoding alpha as dye', async () => {
  for (const alias of [false, true]) {
    const png = markedSheep(1, 2, false);
    const data = { [sheepSheet]: alias ? markedSheep(1) : png, ...(alias && {
      [be + 'sheep/body.png']: png,
      [be + 'sheep/sheep.texture_set.json']: json({ 'minecraft:texture_set': { color: 'body' } }),
    }) };
    const { out, report } = await convert(false, data);
    const body = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
    expect([body.height, body.rgba[(9 * 64 + 9) * 4 + 3]]).toEqual([32, 2]);
    expect(report.details.find(d => d.outputPath === sheepBody + '.png')?.reason).toContain('mask');
  }
});

it.each(['1.12.0', '1.14.0', '1.16.0', '1.18.0', '1.19.0'])('uses the same adult sheep nets for Bedrock %s without enabling unrelated models', async bedrock => {
  const options = { java: '1.16.2', bedrock };
  const { out } = await convert(false, { [sheepSheet]: markedSheep(1) }, options);
  const body = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
  expect([body.width, body.height, body.rgba[(9 * 64 + 9) * 4 + 3]]).toEqual([64, 32, 255]);
  const packed = await convert(true, { [sheepBody + '.png']: out[sheepBody + '.png'], [sheepBody + '_fur.png']: out[sheepBody + '_fur.png'] }, options);
  expect(decodeImageToRgbaSync(packed.out[sheepSheet])!.height).toBe(64);
});

it.each(['1.17.0', '1.21.30', '1.26.71'])('keeps an unverified combined Bedrock %s atlas out of the active Java body slot', async bedrock => {
  const original = markedSheep(2);
  const { out, report } = await convert(false, { [sheepSheet]: original, 'textures/blocks/stone.png': sheet(16, 16, 61) },
    { java: '1.16.2', bedrock, auto: true });
  expect(out[sheepBody + '.png']).toBeUndefined();
  const detail = report.details.find(d => d.filename === sheepSheet)!;
  expect(detail).toMatchObject({ status: 'skipped', warning: true });
  expect(out[detail.outputPath!]).toEqual(original);
});

it.each(['1.13.0', '1.16.2', '1.21.11', '26.1.0', '26.4.0'])('resolves trident icon, held/thrown body and riptide separately for Java %s', async java => {
  const flat = !java.startsWith('26.');
  const prefix = je + (flat ? '' : 'trident/');
  const input = { 'textures/items/trident.png': sheet(16, 16, 10), [be + 'trident.tga']: sheet(32, 32, 77, 111, true),
    [be + 'trident_riptide.png']: sheet(64, 64, 55, 86), [be + 'trident_normal.png']: sheet(32, 32, 17) };
  for (const files of orders(input)) {
    const { out } = await convert(false, files, { java });
    same(out, 'assets/minecraft/textures/item/trident.png', input['textures/items/trident.png']);
    same(out, prefix + 'trident.png', input[be + 'trident.tga']);
    same(out, prefix + 'trident_riptide.png', input[be + 'trident_riptide.png']);
    expect(out[prefix + 'trident_n.png']).toBeDefined();
    expect(out[je + (flat ? 'trident/' : '') + 'trident.png']).toBeUndefined();
    const back = await convert(true, { [prefix + 'trident.png']: out[prefix + 'trident.png'],
      [prefix + 'trident_riptide.png']: out[prefix + 'trident_riptide.png'] }, { java });
    same(back.out, be + 'trident.png', input[be + 'trident.tga']);
    same(back.out, be + 'trident_riptide.png', input[be + 'trident_riptide.png']);
  }
});

it('does not turn an unavailable trident or its material into a successful Java 1.12 replacement', async () => {
  const input = { [be + 'trident.png']: sheet(32, 32, 11), [be + 'trident_riptide.png']: sheet(64, 64, 12),
    [be + 'trident.texture_set.json']: json({ 'minecraft:texture_set': { color: 'trident', normal: 'trident_normal' } }),
    [be + 'trident_normal.png']: sheet(32, 32, 4), 'textures/items/trident.png': sheet(16, 16, 13) };
  const { out, report } = await convert(false, { ...input, 'textures/blocks/stone.png': sheet(16, 16, 5) }, { java: '1.12.2' });
  expect(Object.keys(out).some(p => p.startsWith('assets/') && p.includes('trident'))).toBe(false);
  for (const [name, bytes] of Object.entries(input)) {
    expect(report.details.find(d => d.filename === name)).toMatchObject({ status: 'skipped', warning: true });
    expect(out['packbridge-originals/' + name]).toEqual(bytes);
  }
});

it('uses the thrown trident reference to select the layered TGA, not the icon or an unrelated PNG', async () => {
  const png = be + 'trident.png', tga = 'subpacks/a/' + be + 'trident.tga';
  const files = { [png]: sheet(32, 32, 27), [tga]: sheet(64, 64, 67, 107, true),
    'textures/items/trident.png': sheet(16, 16, 86), 'manifest.json': json({ format_version: 2, header: {
      name: 'sample', min_engine_version: [1, 26, 70] }, modules: [{ type: 'resources' }], subpacks: [{ name: 'A', folder_name: 'a' }] }) };
  for (const f of orders(files)) {
    const { buffer } = await convertBuffer(zipSync(f).slice().buffer, 'a.mcpack', {
      direction: 'bedrock-to-java', javaVersionId: '1.16.2', bedrockVersionId: '1.26.70', enableModelConversion: true,
      enablePbrConversion: true, enableGuiConversion: false, enableAudioReencode: false,
    });
    const out = unzipSync(buffer);
    same(out, je + 'trident.png', files[tga]);
    expect(out['packbridge-originals/' + png]).toEqual(files[png]);
  }
});

it('resolves competing formats of one verified actor before any material or layer is split', async () => {
  const spear = be + 'trident', png = sheepSheet.replace('.tga', '.png');
  for (const bad of [false, true]) {
    const input = { [png]: markedSheep(1, 1, false), [sheepSheet]: bad ? new Uint8Array(2) : markedSheep(1),
      [spear + '.png']: sheet(32, 32, 11), [spear + '.tga']: bad ? new Uint8Array(2) : sheet(32, 32, 52, 255, true) };
    for (const files of orders(input)) {
      const { out, report } = await convert(false, files, { java: '1.16.2' });
      same(out, je + 'trident.png', input[spear + (bad ? '.png' : '.tga')]);
      expect(decodeImageToRgbaSync(out[sheepBody + '.png'])!.rgba[(9 * 64 + 9) * 4 + 3]).toBe(bad ? 1 : 255);
      for (const file of [bad ? sheepSheet : png, spear + (bad ? '.tga' : '.png')]) {
        expect(out['packbridge-originals/' + file]).toEqual(input[file]);
        expect(report.details.filter(d => d.filename === file && d.warning && d.status === 'skipped')).toHaveLength(1);
      }
    }
  }
});

it('keeps the declared sheep and trident colors on their own roles even with PBR disabled', async () => {
  const set = (color: string, normal: string) => json({
    format_version: '1.16.100', 'minecraft:texture_set': { color, normal },
  });
  const input = {
    [be + 'sheep/sheep.texture_set.json']: set('skin', 'crease'),
    [be + 'sheep/skin.tga']: markedSheep(1),
    [be + 'sheep/crease.png']: sheet(64, 64, 34),
    [be + 'trident.texture_set.json']: set('haft', 'groove'),
    [be + 'haft.png']: sheet(32, 32, 70),
    [be + 'groove.png']: sheet(32, 32, 130),
    [be + 'trident.png']: sheet(32, 32, 52),
  };
  for (const pbr of [false, true]) for (const files of orders(input)) {
    const { out, report } = await convert(false, files, { java: '1.16.2', pbr });
    const skin = decodeImageToRgbaSync(out[sheepBody + '.png'])!;
    expect([skin.height, skin.rgba[4 * (64 * 10 + 9) + 3]]).toEqual([32, 255]);
    expect(out[sheepBody + '_fur.png']).toBeDefined();
    same(out, je + 'trident.png', input[be + 'haft.png']);
    expect(out[je + 'trident_n.png'] !== undefined).toBe(pbr);
    expect(Object.keys(out).filter(k => k.startsWith(je) && /(?:skin|crease|haft|groove)\.png$/.test(k))).toEqual([]);
    expect(report.details.some(d => d.filename === be + 'sheep/skin.tga' && d.status === 'converted')).toBe(true);
  }
});

it('does not use an inactive model name or a disabled trident as a replacement, even when the icon is valid', async () => {
  for (const beta of [false, null]) {
    const icon = sheet(16, 16, 3);
    const input = { [be + 'trident.tga']: sheet(32, 32, 27, 255, true),
      [be + 'trident_normal.png']: sheet(32, 32, 98),
      [be + 'trident_riptide.png']: sheet(64, 64, 99), 'textures/items/trident.png': icon };
    const { out, report } = await convert(false, input, { java: '1.16.2', beta });
    same(out, 'assets/minecraft/textures/item/trident.png', icon);
    expect(Object.keys(out).some(p => p.startsWith(je) && p.includes('trident'))).toBe(false);
    expect(report.details.filter(d => d.filename.startsWith(be) && /disabled/i.test(d.reason ?? ''))).toHaveLength(3);
  }
  for (const [java, invalid] of [['1.16.2', 'trident/trident'], ['26.4.0', 'trident']]) {
    const { out, report } = await convert(true, {
      [je + invalid + '.png']: sheet(32, 32, 40), [je + invalid + '_n.png']: sheet(32, 32, 44),
      'assets/minecraft/textures/item/trident.png': sheet(16, 16, 3),
    }, { java });
    expect(Object.keys(out).filter(k => k.startsWith(be) && k.includes('trident'))).toEqual([]);
    expect(report.details.some(d => d.filename === je + invalid + '.png' && d.status === 'skipped' && d.warning)).toBe(true);
  }
});

it.each(['1.8.0', '1.9.0', '1.21.11', '26.1.0'])('binds armor stands and common projectiles to distinct %s entity roles', async java => {
  const data = {
    [be + 'armor_stand.png']: sheet(64, 64, 51), [be + 'arrows.png']: sheet(32, 32, 29),
    [be + 'guardian_beam.png']: sheet(16, 16, 65),
  };
  const paths = [je + (java.startsWith('26.') ? 'armorstand/armorstand' : 'armorstand/wood') + '.png',
    je + (java === '1.8.0' ? 'arrow.png' : 'projectiles/arrow.png'),
    je + (java.startsWith('26.') ? 'guardian/' : '') + 'guardian_beam.png'];
  const j = await convert(false, data, { java });
  paths.forEach((path, i) => same(j.out, path, Object.values(data)[i]));
  const b = await convert(true, Object.fromEntries(paths.map(p => [p, j.out[p]])), { java });
  for (const [p, bytes] of Object.entries(data)) same(b.out, p, bytes);
});

const lamb = je + 'sheep/sheep_baby.png';
const fleece = je + 'sheep/sheep_wool_baby.png';
const lambTga = be + 'sheep/sheep_baby.tga';

it.each([1, 2, 3, 4, 8, 16])('joins and splits the baby sheep tint mask at %ix', async scale => {
  const side = 32 * scale;
  const face = (x: number, y: number) => x < side && (x + 5 * y) % 13 !== 0;
  const tint = (x: number, y: number) => face(x, y) && y % 3 === 1;
  const input = {
    [lamb]: sheet(side * 2, side, 31, (x, y) => face(x, y) ? 255 : 0),
    [fleece]: sheet(side * 2, side, 31, (x, y) => tint(x, y) ? 255 : 0),
  };
  const packed = sheet(side, side, 31, (x, y) => tint(x, y) ? 255 : face(x, y) ? 1 : 0, true);
  const versions = { java: scale === 3 ? '26.1.0' : '26.4.0', bedrock: scale === 2 ? '1.26.50' : '1.26.70' };
  const a = await convert(true, input, versions);
  same(a.out, lambTga, packed);
  expect(a.report.details.filter(d => d.outputPath === lambTga)).toHaveLength(2);
  expect(a.report.convertedCount).toBe(3);
  const b = await convert(false, { [lambTga]: packed }, versions);
  expect(b.report.convertedCount).toBe(3);
  for (const p of [lamb, fleece]) {
    const actual = decodeImageToRgbaSync(b.out[p])!;
    const expected = decodeImageToRgbaSync(input[p])!;
    expect([actual.width, actual.height]).toEqual([side * 2, side]);
    for (let i = 0; i < actual.rgba.length; i += 4) {
      if (expected.rgba[i + 3] === 0) expected.rgba.fill(0, i, i + 4);
      if (actual.rgba[i + 3] === 0) actual.rgba.fill(0, i, i + 4);
    }
    expect(Buffer.from(actual.rgba).equals(Buffer.from(expected.rgba))).toBe(true);
  }
}, 15000);

it('skips ambiguous lambs, incompatible densities, stray wool and unsupported data maps explicitly', async () => {
  const body = sheet(64, 32, 7, x => x < 32 ? 255 : 0);
  const wool = sheet(64, 32, 7, x => x < 16 ? 255 : 0);
  for (const files of [
    { [lamb]: body }, { [fleece]: wool }, { [lamb]: body, [fleece]: sheet(128, 64, 7) },
    { [lamb]: sheet(64, 32, 7), [fleece]: wool },
    { [lamb]: body, [fleece]: sheet(64, 32, 10, x => x < 2 ? 255 : 0) },
  ]) {
    const { out, report } = await convert(true, files);
    expect(Object.keys(out).filter(p => p.includes('/sheep/'))).toEqual([]);
    expect(report.details.filter(d => d.warning && d.status === 'skipped')).toHaveLength(Object.keys(files).length);
  }
  const a = await convert(true, { [lamb]: body, [fleece]: wool, [lamb.replace('.png', '_n.png')]: body });
  expect(a.out[lambTga]).toBeDefined();
  expect(a.report.details.find(d => d.filename.endsWith('_n.png'))).toMatchObject({ status: 'skipped', warning: true });
  const b = await convert(false, { [lambTga]: sheet(32, 32, 7, 127, true) });
  expect(b.report.details.find(d => d.filename === lambTga)).toMatchObject({ status: 'skipped', warning: true });
});

it.each([
  ['1.8.0', '1.20.0'], ['1.14.0', '1.20.50'], ['1.21.4', '1.21.0'],
  ['1.21.5', '1.21.50'], ['26.3.0', '1.26.60'], ['26.4.0', '1.26.50'],
])('uses the adult sheets shared by Java %s and Bedrock %s without altering their generation', async (java, bedrock) => {
  const opts = { java, bedrock };
  const format = JAVA_VERSIONS.find(v => v.id === java)!.packFormat;
  const fur = format < 55 ? '_fur' : '_wool';
  const sheep = 'sheep/sheep';
  const zombie = 'zombie/zombie';
  const fox = 'fox/' + (format >= 84 ? 'fox_snow' : 'snow_fox');
  const javaFiles: Files = {
    [je + sheep + '.png']: sheet(128, 64, 2),
    [je + sheep + fur + '.png']: sheet(128, 64, 3),
    [je + zombie + '.png']: sheet(128, 128, 4, (_, y) => y < 64 ? 255 : 0),
    [je + zombie + '_n.png']: sheet(128, 128, 5),
  };
  if (format >= 4) {
    javaFiles[je + fox + '.png'] = javaFiles[je + fox + '_sleep.png'] = sheet(96, 64, 6);
    javaFiles[je + 'zombie/husk.png'] = javaFiles[je + zombie + '.png'];
  }
  const b = await convert(true, javaFiles, opts);
  same(b.out, be + zombie + '.png', sheet(128, 64, 4));
  const normal = decodeImageToRgbaSync(b.out[be + zombie + '_normal.png'])!;
  expect([normal.width, normal.height]).toEqual([128, 64]);
  const combined = b.out[be + sheep + '.tga'];
  expect(combined).toBeDefined();
  const back: Files = { [be + sheep + '.tga']: combined, [be + zombie + '.png']: b.out[be + zombie + '.png'],
    [be + zombie + '_normal.png']: b.out[be + zombie + '_normal.png'] };
  const arctic = be + 'fox/arctic_fox.png';
  if (format >= 4) {
    same(b.out, be + 'zombie/husk.png', sheet(128, 64, 4));
    const image = decodeImageToRgbaSync(b.out[arctic])!;
    expect([image.width, image.height]).toEqual([128, 64]);
    expect(Array.from(image.rgba.slice(6 * 2 * 4, 6 * 2 * 4 + 4))).toEqual([6, 14, 10, 255]);
    back[arctic] = b.out[arctic];
  }
  const j = await convert(false, back, opts);
  for (const path of [sheep, sheep + fur]) same(j.out, je + path + '.png', javaFiles[je + path + '.png']);
  const padded = new Uint8Array(128 * 128 * 4);
  padded.set(decodeImageToRgbaSync(sheet(128, 64, 4))!.rgba);
  same(j.out, je + zombie + '.png', encodeRgbaToPngSync(128, 128, padded));
  expect(decodeImageToRgbaSync(j.out[je + zombie + '_n.png'])!.height).toBe(128);
  if (format < 55) expect(j.out[je + sheep + '_wool_undercoat.png']).toBeUndefined();
  if (format >= 4) for (const suffix of ['', '_sleep']) expect(j.out[je + fox + suffix + '.png']).toBeDefined();
});

it('keeps pre-husk renderers, older foxes and layered sheep free of orphan color and material maps', async () => {
  const old = { java: '1.9.0', bedrock: '1.20.80' };
  const r = await convert(false, {
    [be + 'zombie/husk.png']: sheet(64, 32, 1),
    [be + 'zombie/husk_normal.png']: sheet(64, 32, 2),
    [be + 'fox/fox.png']: sheet(64, 32, 3),
  }, old);
  expect(Object.keys(r.out).filter(p => p.startsWith(je))).toEqual([]);
  const body = je + 'sheep/sheep';
  const b = await convert(true, {
    [body + '.png']: sheet(64, 32, 1),
    [body + '_fur.png']: sheet(64, 32, 2),
    [body + '_fur_n.png']: sheet(64, 32, 3),
    [body + '_s.png']: sheet(64, 32, 4),
  }, old);
  expect(Object.keys(b.out).filter(p => p.startsWith(be) && !p.endsWith('/'))).toEqual([be + 'sheep/sheep.tga']);
  expect(b.report.details.filter(d => d.status === 'skipped' && d.warning)).toHaveLength(2);
});

it.each([
  ['1.8.0', '1.20.0'], ['1.21.11', '1.20.80'], ['26.1.0', '1.26.50'], ['26.4.0', '1.26.70'],
])('packs light masks and coalesces shared spider eyes once at %s / %s', async (java, bedrock) => {
  const opts = { java, bedrock };
  const shared = je + (java.startsWith('26.') ? 'spider/' : '') + 'spider_eyes.png';
  const eyes = sheet(64, 32, 99, (x, y) => x === 7 && y === 8 ? 255 : 0);
  const names = ['spider/cave_spider', 'spider/spider', 'enderman/enderman'];
  const input: Files = { [shared]: eyes, [je + 'enderman/enderman_eyes.png']: eyes };
  for (const [i, name] of names.entries()) input[je + name + '.png'] = sheet(64, 32, i + 1);
  for (const files of orders(input)) {
    const b = await convert(true, files, opts);
    const reverse: Files = {};
    for (const [i, name] of names.entries()) {
      const p = be + name + '.tga';
      expect(b.out[p], p).toBeDefined();
      const { rgba } = decodeImageToRgbaSync(b.out[p])!;
      const eye = 4 * (8 * 64 + 7);
      expect(Array.from(rgba.slice(eye, eye + 4))).toEqual([99, 7, 8, 3]);
      expect(Array.from(rgba.slice(0, 4))).toEqual([i + 1, 0, 0, 255]);
      reverse[p] = b.out[p];
    }
    expect(b.report.skippedCount).toBe(0);
    const j = await convert(false, reverse, opts);
    expect(j.report.convertedCount).toBe(6);
    expect(j.report.skippedCount).toBe(0);
    expect(j.report.details.filter(d => d.outputPath === shared)).toHaveLength(1);
    for (const name of names) expect(j.out[je + name + '.png']).toBeDefined();
    for (const path of [shared, je + 'enderman/enderman_eyes.png']) {
      expect(decodeImageToRgbaSync(j.out[path])!.rgba.filter((a, i) => i % 4 === 3 && a)).toHaveLength(1);
    }
  }
});

it.each([1, 2, 3, 4, 8, 16])('keeps the wolf collar separate from adult and puppy fur at %ix', async scale => {
  const files: Files = {};
  for (const age of ['', '_baby']) {
    const width = (age ? 32 : 64) * scale;
    for (const [id, tag] of [['wolf', 1], ['wolf_ashen', 2]] as const) {
      files[je + 'wolf/' + id + '_tame' + age + '.png'] = sheet(width, 32 * scale, tag);
    }
    files[je + 'wolf/wolf_collar' + age + '.png'] = sheet(width, 32 * scale, age ? 6 : 5,
      (x, y) => x < scale && y < scale ? 255 : 0);
  }
  const b = await convert(true, files);
  const reverse: Files = {};
  for (const age of ['', '_baby']) {
    for (const [id, tag] of [['wolf', 1], ['wolf_ashen', 2]] as const) {
      const path = be + 'wolf/' + id + '_tame' + age + '.tga';
      expect(b.out[path], path).toBeDefined();
      const image = decodeImageToRgbaSync(b.out[path])!;
      expect(Array.from(image.rgba.slice(0, 4))).toEqual([age ? 6 : 5, 0, 0, 255]);
      expect(Array.from(image.rgba.slice(scale * 4, scale * 4 + 4))).toEqual([tag, scale, 0, age || tag === 2 ? 1 : 4]);
      reverse[path] = b.out[path];
    }
  }
  expect(b.report.skippedCount).toBe(0);
  expect(b.report.details.filter(d => d.filename.includes('wolf_collar'))).toHaveLength(2);
  for (const input of orders(reverse)) {
    const j = await convert(false, input);
    expect(j.report.skippedCount).toBe(0);
    for (const path of Object.keys(files)) expect(j.out[path], path).toBeDefined();
    expect(j.report.convertedCount).toBe(7);
    const marked = decodeImageToRgbaSync(j.out[je + 'wolf/wolf_collar.png'])!.rgba.filter((a, i) => i % 4 === 3 && a);
    expect(marked).toHaveLength(scale * scale);
  }
}, 30000);

it('retains both bodies but never picks an arbitrary shared mask when variants disagree', async () => {
  for (const files of orders({
    [be + 'spider/spider.tga']: sheet(64, 32, 1, x => x === 0 ? 3 : 255, true),
    [be + 'spider/cave_spider.tga']: sheet(64, 32, 2, x => x === 0 ? 3 : 255, true),
  })) {
    const { out, report } = await convert(false, files);
    expect(out[je + 'spider/spider_eyes.png']).toBeUndefined();
    expect(report.details.some(d => d.warning && /conflicting shared/i.test(d.reason ?? ''))).toBe(true);
    same(out, je + 'spider/spider.png', sheet(64, 32, 1));
    same(out, je + 'spider/cave_spider.png', sheet(64, 32, 2));
    expect(report.convertedCount).toBe(3);
  }
});

it('keeps 1.14 two-sided dragon wings and fills the Bedrock underside of 1.15+ sheets at scaled coordinates', async () => {
  for (const [java, scale] of [['1.14.0', 1], ['1.15.0', 1], ['26.4.0', 3]] as const) {
    const n = 256 * scale;
    const body = sheet(n, n, 4, (x, y) => java !== '1.14.0' &&
      x >= 56 * scale && x < 112 * scale && y >= 88 * scale && y < 200 * scale ? 0 : 255);
    const b = await convert(true, {
      [je + 'enderdragon/dragon.png']: body,
      [je + 'enderdragon/dragon_exploding.png']: body,
      [je + 'enderdragon/dragon_eyes.png']: sheet(n, n, 9, (x, y) => x === 1 && y === 1 ? 255 : 0),
    }, { java });
    const back: Files = {};
    for (const p of [be + 'dragon/dragon.tga', be + 'dragon/dragon_exploding.png']) {
      expect(b.out[p], p).toBeDefined();
      const { rgba } = decodeImageToRgbaSync(b.out[p])!;
      for (const y of [87, 88, 143, 144, 199, 200]) {
        const at = (y * scale * n + 56 * scale) * 4;
        expect(rgba[at + 1]).toBe(java === '1.14.0' || y < 88 || y >= 200 ? 56 * scale : 0);
        expect(rgba[at + 3]).toBe(255);
      }
      expect(rgba[(n + 1) * 4]).toBe(p.endsWith('tga') ? 9 : 4);
      back[p] = b.out[p];
    }
    const j = await convert(false, back, { java });
    expect(j.out[je + 'enderdragon/dragon.png']).toBeDefined();
    expect(j.out[je + 'enderdragon/dragon_exploding.png']).toBeDefined();
    expect(j.out[je + 'enderdragon/dragon_eyes.png']).toBeUndefined();
    expect(j.report.details.some(d => d.warning && /eyes/i.test(d.reason ?? ''))).toBe(true);
  }
});

it.each([1, 2, 3, 4, 8, 16])('composes the two baby drowned head nets and the visible limb colors at %ix', async scale => {
  const body = je + 'zombie/drowned_baby.png', layer = je + 'zombie/drowned_outer_layer_baby.png';
  const combined = be + 'zombie/drowned_baby.tga';
  const n = 64 * scale;
  const inner = sheet(n, n, 12);
  const outer = sheet(n, n, 76, (x, y) => (y < 16 * scale ? x >= 32 * scale : x < 36 * scale) ? 255 : 0);
  const b = await convert(true, { [layer]: outer, [body]: inner });
  expect(b.out[combined]).toBeDefined();
  expect(b.report.skippedCount).toBe(0);
  expect(b.report.convertedCount).toBe(3);
  const result = decodeImageToRgbaSync(b.out[combined])!;
  const j = await convert(false, { [combined]: b.out[combined] });
  const base = decodeImageToRgbaSync(j.out[body])!;
  const hat = decodeImageToRgbaSync(j.out[layer])!;
  // Two head cubes, torso, arms and legs. Check all faces, not just their origins.
  const roles = [ [3, 3, 6, 6, 6, 12], [35, 3, 6, 6, 6, 76], [16, 16, 4, 5, 2, 76],
    [28, 16, 2, 5, 2, 76], [36, 16, 2, 5, 2, 12], [0, 16, 2, 4, 2, 76], [8, 16, 2, 4, 2, 76] ];
  let samples = 0, errors = 0;
  for (const [u, v, w, h, d, tag] of roles) {
    for (let y = v * scale; y < (v + h + d) * scale; y++) {
      const top = y < (v + d) * scale;
      for (let x = (u + (top ? d : 0)) * scale; x < (u + 2 * w + (top ? d : 2 * d)) * scale; x++) {
        const p = (y * n + x) * 4;
        const color = tag + (x >> 8) + (y >> 8) * 8;
        const active = u === 35 ? hat : base;
        if (result.rgba[p] !== color || result.rgba[p + 1] !== (x & 255) || result.rgba[p + 2] !== (y & 255) ||
            result.rgba[p + 3] !== 255 || active.rgba[p] !== color || (u === 35 ? base : hat).rgba[p + 3]) errors++;
        samples++;
      }
    }
  }
  expect(samples).toBe(684 * scale * scale);
  expect(errors).toBe(0);
  expect(result.rgba[3]).toBe(0);
  expect(j.report.details.some(d => d.warning && /covered/i.test(d.reason ?? ''))).toBe(true);
}, 30000);

it('declines ambiguous baby drowned layers, composite PBR and material alpha without discarding a block', async () => {
  const stem = je + 'zombie/drowned_baby', overlay = je + 'zombie/drowned_outer_layer_baby.png';
  const rock = 'assets/minecraft/textures/block/stone.png';
  for (const peer of [{}, { [overlay]: sheet(128, 128, 33) }, { [overlay]: sheet(64, 64, 33, 12) }]) {
    const { out, report } = await convert(true, {
      [stem + '.png']: sheet(64, 64, 21), [stem + '_n.png']: sheet(64, 64, 22), [rock]: sheet(16, 16, 4), ...peer,
    });
    expect(Object.keys(out).filter(p => p.includes('drowned'))).toEqual([]);
    expect(report.details.find(d => d.filename === stem + '.png')?.warning).toBe(true);
    same(out, 'textures/blocks/stone.png', sheet(16, 16, 4));
  }
  const invalid = await convert(false, { [be + 'zombie/drowned_baby.tga']: sheet(64, 64, 3, 191, true) });
  expect(invalid.report.details.some(d => d.warning && d.status === 'skipped' && /alpha/i.test(d.reason ?? ''))).toBe(true);
});

it.each([1, 2, 3, 4, 8, 16])('packs horse armor dye and fixed trim independently of the inventory icon at %ix', async scale => {
  const j = je + 'equipment/horse_body/leather';
  const b = be + 'horse2/armor/horse_armor_leather';
  const w = scale * 64;
  const base = sheet(w, w, 11, x => x < 21 * scale ? 255 : 0);
  const fixed = sheet(w, w, 32, x => x >= 21 * scale && x < 44 * scale ? 255 : 0);
  const forward = await convert(true, { [j + '_overlay.png']: fixed, [j + '.png']: base });
  expect(forward.out[b + '.tga']).toBeDefined();
  expect(forward.report.skippedCount).toBe(0);
  const image = decodeImageToRgbaSync(forward.out[b + '.tga'])!;
  expect(Array.from(image.rgba.slice(0, 4))).toEqual([11, 0, 0, 255]);
  const pos = 21 * scale * 4;
  expect(Array.from(image.rgba.slice(pos, pos + 4))).toEqual([32 + (21 * scale >> 8), 21 * scale & 255, 0, 3]);
  expect(image.rgba[44 * scale * 4 + 3]).toBe(0);
  const reverse = await convert(false, { [b + '.tga']: forward.out[b + '.tga'] });
  for (const [name, src] of [['.png', base], ['_overlay.png', fixed]] as const) {
    const expected = decodeImageToRgbaSync(src)!.rgba;
    const actual = decodeImageToRgbaSync(reverse.out[j + name])!.rgba;
    expect(actual.every((v, i) => expected[(i & ~3) + 3] ? v === expected[i] : i % 4 !== 3 || !v)).toBe(true);
  }
}, 30000);

it('uses pack 75 for separate horse trim, prioritizes the active TGA and rejects unrepresentable masks', async () => {
  const src = be + 'horse2/armor/horse_armor_leather';
  const dst = je + 'equipment/horse_body/leather';
  const mask = sheet(64, 64, 12, x => [0, 2, 3, 4, 255][x % 5], true);
  for (const files of orders({
    [src + '.tga']: mask, [src + '.png']: sheet(64, 64, 42), [src + '_normal.png']: sheet(64, 64, 122),
    [be + 'horse/armor/horse_armor_leather.png']: sheet(128, 128, 55),
  })) {
    const r = await convert(false, files, { java: '1.21.11' });
    for (const [suffix, expected] of [['', [0, 0, 0, 0, 255]], ['_overlay', [0, 255, 255, 255, 0]]] as const) {
      const data = decodeImageToRgbaSync(r.out[dst + suffix + '.png'])!;
      expect([0, 1, 2, 3, 4].map(x => data.rgba[4 * x + 3])).toEqual(expected);
    }
    expect(r.out[dst + '_n.png']).toBeUndefined();
    expect(r.report.details.filter(d => d.outputPath === dst + '.png' && d.status === 'converted')).toHaveLength(1);
  }
  const old = await convert(false, { [src + '.tga']: mask }, { java: '1.21.9' });
  expect(old.out[dst + '_overlay.png']).toBeUndefined();
  expect(old.report.details.some(d => d.warning && /trim/.test(d.reason ?? ''))).toBe(true);
  for (const layers of [{}, { [dst + '_overlay.png']: sheet(128, 128, 3) }, { [dst + '_overlay.png']: sheet(64, 64, 3, 128) }]) {
    const invalid = await convert(true, { [dst + '.png']: sheet(64, 64, 32), ...layers });
    expect(invalid.out[src + '.tga']).toBeUndefined();
    expect(invalid.report.details.some(d => d.warning)).toBe(true);
  }
});

for (const forward of [true, false]) {
  it.each([
    ['1.13.0', '1.20.0'], ['1.14.0', '1.20.0'], ['1.16.0', '1.20.50'], ['1.19.0', '1.20.80'], ['1.20.5', '1.21.0'],
    ['1.21.11', '1.26.60'], ['26.3.0', '1.26.50'],
  ])('resolves old body names and equipment paths at %s / %s, JE source=' + forward, async (java, bedrock) => {
    const input: Files = {}, expected: Files = {};
    const format = JAVA_VERSIONS.find(v => v.id === java)!.packFormat;
    const folders = format >= 84;
    const pair = (j: string, b: string, w = 64, h = 64, light = false) => {
      const a = je + j + '.png', k = be + b + (light ? '.tga' : '.png');
      const id = 40 + Object.keys(input).length;
      input[forward ? a : k] = sheet(w, h, id, light && !forward ? 90 : 255, light && !forward);
      expected[forward ? k : a] = sheet(w, h, id, light && forward ? 90 : 255);
    };
    const dolphin = je + (folders ? 'dolphin/dolphin.png' : 'dolphin.png');
    input[forward ? dolphin : be + 'dolphin.png'] = sheet(64, 64, 39);
    for (const [id, h] of [['silverfish', 32], ['endermite', 32], ['witch', 128]] as const) {
      pair(folders ? id + '/' + id : id, id, 64, h);
    }
    pair(folders ? 'guardian/guardian_elder' : 'guardian_elder', 'guardian_elder');
    pair(folders ? 'blaze/blaze' : 'blaze', 'blaze', 64, 32, true);
    pair(folders ? 'llama/llama_gray' : 'llama/gray', 'llama/llama_gray', 128, 64);
    pair(format >= 7 ? 'squid/squid' : 'squid', 'squid', 64, 32);
    pair(format >= 42 ? 'equipment/horse_body/iron' : 'horse/armor/horse_armor_iron', 'horse2/armor/horse_armor_iron');
    if (format >= 5) {
      pair('strider/strider_cold', 'strider/strider_suffocated', 64, 128);
      pair('piglin/zombified_piglin', 'piglin/zombie_piglin');
    }
    if (format >= 9) pair(folders ? 'frog/frog_warm' : 'frog/warm_frog', 'frog/warm_frog', 48, 48);
    if (format >= 22) pair(folders ? 'bat/bat' : 'bat', 'bat_v2', 32, 32);
    if (format >= 32) pair(folders ? 'armadillo/armadillo' : 'armadillo', 'armadillo');
    if (format >= 69) pair(folders ? 'copper_golem/copper_golem_eyes_exposed' : 'copper_golem/exposed_copper_golem_eyes', 'copper_golem/copper_golem_eyes_exposed');
    const primary = folders ? 'turtle/turtle' : 'turtle/big_sea_turtle';
    const j = je + primary, b = be + 'sea_turtle';
    const src = forward ? j : b, dst = forward ? b : j;
    input[src + '.png'] = sheet(384, 192, 41);
    input[src + (forward ? '_n.png' : '_normal.png')] = sheet(384, 192, 113);
    const { out } = await convert(forward, input, { java, bedrock });
    for (const [p, bytes] of Object.entries(expected)) same(out, p, bytes);
    const body = decodeImageToRgbaSync(out[forward ? be + 'dolphin.png' : dolphin])!;
    const index = 4 * (forward ? 26 * 64 : 13 * 64 + 22);
    expect([...body.rgba.slice(index, index + 3)]).toEqual(forward ? [39, 22, 13] : [39, 0, 26]);
    for (const suffix of ['.png', forward ? '_normal.png' : '_n.png']) {
      const image = decodeImageToRgbaSync(out[dst + suffix])!;
      expect(image.width).toBe(384);
      expect(image.rgba[4 * 17 + 1]).toBe(forward ? 20 : 14);
    }
  });
}


it.each([1, 2, 3, 4, 8])('samples the adult dolphin body, fins and tail independently of the calf at %ix', async scale => {
  // Independent source/renderer probes. Same-sized atlases do not share the same body UVs.
  const probes = [
    [6, 0, 6, 0], [4, 13, 4, 13], [35, 0, 13, 13], [22, 13, 0, 26], [63, 19, 41, 32],
    [11, 19, 11, 33], [29, 34, 29, 48], [25, 20, 6, 49], [50, 26, 31, 55],
    // The dorsal fin has a quarter-turn about X. Its front faces down
    // on the target, even where the stock texture has near-identical colors.
    [56, 0, 33, 4], [57, 4, 38, 8], [51, 5, 32, 4], [55, 8, 29, 8], [57, 5, 34, 8],
    [56, 5, 34, 3], [56, 8, 34, 0], [62, 5, 33, 3], [62, 8, 33, 0],
    [48, 27, 50, 3], [54, 30, 44, 0], [56, 27, 52, 3], [55, 20, 50, 4],
    [55, 27, 43, 4], [55, 30, 40, 4], [63, 27, 52, 4], [63, 30, 55, 4],
    [56, 20, 57, 4], [56, 26, 63, 4],
  ];
  const side = scale * 64;
  for (const forward of [true, false]) {
    const j = je + 'dolphin/dolphin', b = be + 'dolphin';
    const [src, dst] = forward ? [j, b] : [b, j];
    const baby = sheet(64, 64, 182);
    const { out, report } = await convert(forward, {
      [src + (forward ? '.png' : '.tga')]: sheet(side, side, 7, 255, !forward),
      [src + (forward ? '_n.png' : '_normal.png')]: sheet(side, side, 86),
      [(forward ? je : be) + 'dolphin/dolphin_baby.png']: baby,
    });
    same(out, (forward ? be : je) + 'dolphin/dolphin_baby.png', baby);
    const color = decodeImageToRgbaSync(out[dst + '.png'])!;
    const normal = decodeImageToRgbaSync(out[dst + (forward ? '_normal.png' : '_n.png')])!;
    for (const [jx, jy, bx, by] of probes) {
      const [x, y, tx, ty] = forward ? [jx, jy, bx, by] : [bx, by, jx, jy];
      const p = 4 * (ty * side + tx) * scale;
      // Reversed axes select the last subtexel of a source texel.
      const sx = color.rgba[p + 1] + 256 * ((color.rgba[p] - 7) % 8);
      const sy = color.rgba[p + 2] + 256 * Math.floor((color.rgba[p] - 7) / 8);
      expect([Math.floor(sx / scale), Math.floor(sy / scale), color.rgba[p + 3]], [tx, ty].join()).toEqual([x, y, 255]);
    }
    const body = 4 * (forward ? 26 * side : 13 * side + 22) * scale;
    expect(normal.rgba[body + 1]).toBe(forward ? 22 * scale : 0);
    if (forward) {
      const root = 4 * (6 * side + 51) * scale;
      expect(color.rgba[root + 1]).toBe(54 * scale % 256);
      expect(normal.rgba[root + 1]).toBe(255 - 54 * scale % 256);
      const tip = 4 * 51 * scale;
      expect(color.rgba[tip + 1]).toBe((49 * scale - 1) % 256);
    }
    expect(report.details.some(d => d.warning && /fin/.test(d.reason ?? ''))).toBe(true);
  }
}, 15000);

for (const forward of [true, false]) {
  it.each([
    ['1.8.0', '1.20.0'], ['1.20.5', '1.21.50'], ['1.21.5', '1.26.50'],
    ['1.21.11', '1.26.70'], ['26.1.0', '1.26.50'], ['26.4.0', '1.26.70'],
  ])('resolves regional and legacy skin names at %s / %s, JE source=' + forward, async (java, bedrock) => {
    const format = JAVA_VERSIONS.find(v => v.id === java)!.packFormat;
    const input: Files = {}, expected: Files = {};
    const pair = (j: string, b: string, h: number) => {
      const [src, dst] = forward ? [je + j, be + b] : [be + b, je + j];
      const pixels = sheet(192, 3 * h, Object.keys(input).length + 21, (x, y) => (x + y) & 255, !forward);
      input[src + (forward ? '.png' : '.tga')] = pixels;
      expected[dst + '.png'] = pixels;
    };
    if (format < 55) {
      pair('chicken', 'chicken', 32);
      pair('cow/cow', 'cow/cow', 32);
      pair(format === 1 ? 'cow/mooshroom' : 'cow/red_mooshroom', 'cow/mooshroom', 32);
      pair('pig/pig', 'pig/pig', 32);
    } else {
      for (const temp of ['cold', 'temperate', 'warm']) {
        const javaSkin = (kind: string) => kind + '/' + (format >= 84 ? kind + '_' + temp : temp + '_' + kind);
        pair(javaSkin('chicken'), 'chicken/chicken' + (temp === 'temperate' ? '' : '_' + temp), 32);
        pair(javaSkin('pig'), 'pig/pig_' + (temp === 'temperate' ? 'v3' : temp), 64);
        if (temp !== 'cold') pair(javaSkin('cow'), 'cow/cow_' + (temp === 'temperate' ? 'v2' : temp), 64);
      }
      pair(format >= 84 ? 'cow/mooshroom_red' : 'cow/red_mooshroom', 'cow/mooshroom_v2', 64);
      pair(format >= 84 ? 'cow/mooshroom_brown' : 'cow/brown_mooshroom', 'cow/brown_mooshroom_v2', 64);
    }
    if (format < 55) pair('rabbit/black', 'rabbit/blackrabbit', 32);
    const { out } = await convert(forward, input, { java, bedrock });
    for (const [file, bytes] of Object.entries(expected)) same(out, file, bytes);
  });

  it('keeps legacy and regional generations apart without losing the ordinary pack, JE source=' + forward, async () => {
    const input = forward ? {
      [je + 'rabbit/black.png']: sheet(64, 32, 18),
      [je + 'illager/vex.png']: sheet(64, 64, 19),
      [je + 'horse/horse_brown.png']: sheet(128, 128, 20),
      [je + 'chicken.png']: sheet(64, 32, 21),
    } : {
      [be + 'rabbit/rabbit_black.png']: sheet(64, 64, 18),
      [be + 'vex/vex.png']: sheet(32, 32, 19),
      [be + 'horse2/horse_brown.png']: sheet(64, 64, 20),
      [be + 'chicken/chicken.png']: sheet(64, 32, 21),
      [be + 'chicken/chicken_temperate_baby.png']: sheet(16, 16, 22),
      [be + 'cow/cow_warm.png']: sheet(64, 64, 23),
    };
    for (const order of orders(input)) {
      const { out, report } = await convert(forward, order, { java: '1.12.2' });
      same(out, forward ? be + 'chicken/chicken.png' : je + 'chicken.png', sheet(64, 32, 21));
      expect(report.convertedCount).toBe(forward ? 3 : 2);
      expect(report.skippedCount).toBe(Object.keys(input).length - 1);
      expect(report.details.filter(d => d.status === 'skipped' && d.reason)).toHaveLength(report.skippedCount);
      expect(Object.keys(out).filter(p => p.includes('/entity/') && p.endsWith('.png'))).toHaveLength(1);
    }
  });
}


it.each([
  ['1.13.0', '1.20.0', 1], ['1.19.4', '1.20.50', 2], ['1.20.0', '1.20.80', 3],
  ['1.21.0', '1.21.0', 4], ['1.21.5', '1.21.50', 8], ['1.21.6', '1.26.50', 16],
  ['26.3.0', '1.26.60', 2], ['26.4.0', '1.26.70', 1],
] as const)('uses both adult drowned layers at %s / %s, %ix', async (java, bedrock, scale) => {
  const side = 64 * scale;
  const body = je + 'zombie/drowned.png', coat = je + 'zombie/drowned_outer_layer.png';
  const tga = be + 'zombie/drowned.tga';
  const settings = { java, bedrock, pbr: scale % 2 === 0 };
  // Individual subtexels on the right arm and the horizontally mirrored left sleeve.
  const x = 46 * scale - 1, y = 21 * scale, u = 36 * scale, v = 55 * scale;
  const inner = new Uint8Array(side * side * 4), outer = inner.slice(), expected = inner.slice();
  inner.set([22, 49, 58, 255], (y * side + x) * 4);
  outer.set([11, 78, 95, 255], (v * side + u) * 4);
  expected.set([22, 49, 58, 255], (y * side + x - 40 * scale) * 4);
  expected.set([11, 78, 95, 255], ((v - 16 * scale) * side + 48 * scale - 1) * 4);
  const inputs = { [body]: encodeRgbaToPngSync(side, side, inner), [coat]: encodeRgbaToPngSync(side, side, outer) };
  const packed = encodeRgbaToTgaSync(side, side, expected);
  for (const order of orders(inputs)) {
    const { out, report } = await convert(true, order, settings);
    same(out, tga, packed);
    expect(report.skippedCount).toBe(0);
    expect(report.convertedCount).toBe(3);
  }
  const { out } = await convert(false, { [tga]: packed }, settings);
  for (const [path, pixels] of Object.entries(inputs)) same(out, path, pixels);
});

it('does not route unknown adult material alpha or a missing outer layer into the legacy copy path', async () => {
  const settings = { java: '1.21.4', bedrock: '1.21.50' };
  const b = be + 'zombie/drowned', j = je + 'zombie/drowned';
  for (const order of orders({ [b + '.png']: sheet(64, 64, 22), [b + '.tga']: sheet(64, 64, 22, 191, true) })) {
    const { out, report } = await convert(false, order, settings);
    expect(out[j + '.png']).toBeUndefined();
    expect(report).toMatchObject({ convertedCount: 0, skippedCount: 3 }); // plus manifest.json
    expect(report.details.filter(d => d.filename.startsWith(b) && d.status === 'skipped')).toHaveLength(2);
    expect(report.details.some(d => d.reason?.includes('non-binary'))).toBe(true);
  }
  const { out, report } = await convert(true, { [j + '.png']: sheet(64, 64, 22) }, settings);
  expect(out[b + '.png'] ?? out[b + '.tga']).toBeUndefined();
  expect(report.details.some(d => d.reason?.includes('drowned_outer_layer'))).toBe(true);
});

it.each([1, 2, 3, 4, 8, 16])('keeps ghast texel density and marks only the legacy charge mask at %ix', async scale => {
  const j = je + 'ghast/ghast_shooting.png', b = be + 'ghast/ghast_shooting.tga';
  const img = sheet(64 * scale, 32 * scale, 23);
  const mask = sheet(64 * scale, 32 * scale, 23, (x, y) => {
    const u = Math.floor(x / scale), v = Math.floor(y / scale);
    if ((v === 20 || v === 21) && [20, 21, 26, 27].includes(u)) return 3;
    if ((v === 26 || v === 30) && (u === 23 || u === 24)) return 3;
    if ([27, 28, 29].includes(v) && u >= 22 && u <= 25) return 3;
    return 255;
  }, true);
  const settings = { java: scale % 2 ? '1.21.5' : '26.4.0', bedrock: '1.21.50' };
  const ghast = je + 'ghast/ghast.png', target = be + 'ghast/ghast.png';
  const result = await convert(true, { [j]: img, [ghast]: img }, settings);
  same(result.out, b, mask);
  same(result.out, target, img);
  const reverse = await convert(false, { [b]: mask, [target]: img }, settings);
  same(reverse.out, j, img);
  same(reverse.out, ghast, img);
  const modern = await convert(true, { [j]: img }, { java: '1.21.5' });
  same(modern.out, b.replace('.tga', '.png'), img);
});

it('declines unrelated alpha on a legacy charging ghast even with a PNG fallback', async () => {
  const stem = be + 'ghast/ghast_shooting';
  for (const order of orders({ [stem + '.png']: sheet(64, 32, 42), [stem + '.tga']: sheet(64, 32, 45, 3, true) })) {
    const { out, report } = await convert(false, order, { bedrock: '1.20.0' });
    expect(out[je + 'ghast/ghast_shooting.png']).toBeUndefined();
    expect(report.details.some(d => d.reason?.includes('material alpha'))).toBe(true);
  }
});


it.each([
  ['1.12.2', '1.20.0', 1], ['1.21.4', '1.26.60', 2], ['1.21.5', '1.21.50', 3],
  ['1.21.11', '1.20.80', 4], ['26.4.0', '1.21.50', 8], ['1.21.4', '1.26.70', 16],
] as const)('aligns the pig, its saddle and body normal at %s / %s, %ix', async (java, bedrock, scale) => {
  const regional = JAVA_VERSIONS.find(v => v.id === java)!.packFormat >= 55;
  const split = bedrock.startsWith('1.26.');
  const j = je + (java === '26.4.0' ? 'pig/pig_temperate' : regional ? 'pig/temperate_pig' : 'pig/pig');
  const saddle = je + (regional ? 'equipment/pig_saddle/saddle' : 'pig/pig_saddle') + '.png';
  const b = be + (split ? 'pig/pig_v3' : 'pig/pig');
  const worn = be + (split ? 'saddle_v2' : 'pig/pig_saddle') + '.png';
  const width = 64 * scale, jh = regional ? width : width / 2, bh = split ? width : width / 2;
  const skin = (h: number) => {
    const rgb = new Uint8Array(width * h * 4);
    for (let y = 0; y < width / 2; y++) {
      for (let x = 0; x < width; x++) rgb.set([55, x, y, 255], (y * width + x) * 4);
    }
    return rgb;
  };
  const offset = ((23 * scale + 1) * width + 36 * scale - 1) * 4;
  const mark = [91, 71, 41, 255];
  const layer = new Uint8Array(width * jh * 4);
  layer.set(mark, offset);
  const packed = split ? new Uint8Array(width * bh * 4) : skin(bh);
  packed.set(mark, offset + (split ? width * scale * 24 * 4 : 0));
  const javaInput = { [j + '.png']: encodeRgbaToPngSync(width, jh, skin(jh)), [saddle]: encodeRgbaToPngSync(width, jh, layer) };
  const bedrockInput = { [b + '.png']: encodeRgbaToPngSync(width, bh, skin(bh)), [worn]: encodeRgbaToPngSync(width, bh, packed) };
  for (const forward of [true, false]) {
    const src = forward ? j : b, dst = forward ? b : j;
    const input = { ...forward ? javaInput : bedrockInput,
      [src + (forward ? '_n.png' : '_normal.png')]: sheet(width, forward ? jh : bh, 83) };
    for (const order of orders(input)) {
      const { out, report } = await convert(forward, order, { java, bedrock });
      for (const [path, expected] of Object.entries(forward ? bedrockInput : javaInput)) same(out, path, expected);
      const normal = decodeImageToRgbaSync(out[dst + (forward ? '_normal.png' : '_n.png')])!;
      expect([normal.width, normal.height]).toEqual([width, forward ? bh : jh]);
      expect(normal.rgba[offset]).toBe(83 + ((36 * scale - 1) >> 8) + 8 * ((23 * scale + 1) >> 8));
      expect(report.skippedCount).toBe(0);
    }
  }
}, 30000);

it('requires the matching pig body and neither copies an unrecognized outfit nor leaks its PBR', async () => {
  const settings = { java: '1.21.5', bedrock: '1.21.50' };
  const j = je + 'equipment/pig_saddle/saddle', b = be + 'pig/pig_saddle';
  const body = be + 'pig/pig.png', skin = sheet(64, 32, 58);
  for (const forward of [true, false]) {
    const src = forward ? j : b;
    const { out, report } = await convert(forward, {
      [src + '.png']: sheet(64, forward ? 64 : 32, 72),
      [src + (forward ? '_n.png' : '_normal.png')]: sheet(64, forward ? 64 : 32, 99),
    }, settings);
    expect(Object.keys(out).some(k => k.includes('saddle'))).toBe(false);
    expect(report.details.some(d => d.reason?.includes('body'))).toBe(true);
  }
  for (const overlay of [sheet(64, 32, 92), skin, sheet(128, 64, 84)]) {
    const { out, report } = await convert(false, { [body]: skin, [b + '.png']: overlay }, settings);
    expect(out[je + 'pig/temperate_pig.png']).toBeDefined();
    expect(out[j + '.png']).toBeUndefined();
    expect(report.skippedCount).toBe(1);
  }
});


it('takes both old pig skins from the selected TGA pair, refuses mixed scales and preserves unrelated pixels', async () => {
  const settings = { java: '1.21.5', bedrock: '1.20.80' };
  const stem = be + 'pig/pig', base = je + 'pig/temperate_pig', saddle = je + 'equipment/pig_saddle/saddle.png';
  const mask = decodeImageToRgbaSync(sheet(128, 64, 34))!;
  mask.rgba.set([91, 55, 12, 255], 4 * (128 * 44 + 81));
  const files = {
    [stem + '.png']: sheet(128, 64, 111),
    [stem + '.tga']: sheet(128, 64, 34, 255, true),
    [stem + '_saddle.png']: sheet(128, 64, 117),
    [stem + '_saddle.tga']: encodeRgbaToTgaSync(128, 64, mask.rgba),
    [stem + '_normal.png']: sheet(256, 128, 80),
    [stem + '_saddle_mer.png']: sheet(128, 64, 39),
    ['textures/blocks/stone.png']: sheet(16, 16, 22),
  };
  for (const order of orders(files)) {
    const { out, report } = await convert(false, order, settings);
    expect(decodeImageToRgbaSync(out[base + '.png'])!.rgba[0]).toBe(34);
    expect(decodeImageToRgbaSync(out[saddle])!.rgba[4 * (128 * 44 + 81)]).toBe(91);
    expect(out[base + '_n.png'] ?? out[saddle.replace('.png', '_s.png')]).toBeUndefined();
    expect(report.skippedCount).toBe(4);
    const off = await convert(false, order, { ...settings, beta: null });
    expect(Object.keys(off.out).filter(p => p.includes('pig'))).toEqual([]);
    same(off.out, 'assets/minecraft/textures/block/stone.png', files['textures/blocks/stone.png']);
  }
});

it('does not crop custom pig body UVs or issue a saddle from a rejected skin', async () => {
  const settings = { java: '26.4.0', bedrock: '1.20.80' };
  const body = je + 'pig/pig_temperate.png', saddle = je + 'equipment/pig_saddle/saddle.png';
  const files = { [body]: sheet(64, 64, 3), [saddle]: sheet(64, 64, 23, (x, y) => x === 32 && y === 25 ? 255 : 0) };
  const { out, report } = await convert(true, files, settings);
  expect(Object.keys(out).filter(p => p.includes('pig'))).toEqual([]);
  expect(report.details.some(d => d.reason?.includes('outside'))).toBe(true);
  const custom = await convert(true, {
    [body]: files[body], 'assets/minecraft/optifine/cem/pig.jem': json({ texture: 'minecraft:entity/pig/pig_temperate' }),
  }, settings);
  const emitted = Object.keys(custom.out).filter(k => k.includes('pig') && k.endsWith('.png'));
  expect(emitted).toHaveLength(1);
  same(custom.out, emitted[0], files[body]);
});

it.each([1, 2, 3, 4, 8, 16])('copies every shared and independent magma face at %ix', async scale => {
  const w = 64 * scale;
  function atlas(modern: boolean, tga: boolean) {
    const height = modern ? w : w / 2;
    const pixels = new Uint8Array(w * height * 4);
    const lane = [[0, 0], [0, 1], [24, 10], [24, 19], [0, 4], [0, 5], [0, 6], [0, 7], [0, 16]];
    const strip = [[0, 0], [0, 9], [0, 18], [0, 27], [32, 0], [32, 9], [32, 18], [32, 27], [24, 40]];
    for (const [i, [a, b]] of lane.entries()) {
      const [u, v] = modern ? strip[i] : [a, b];
      const side = (i === 8 ? 4 : 8) * scale;
      for (let y = 0; y < (i === 8 ? 8 : 9) * scale; y++) {
        for (let x = 0; x < 4 * side; x++) {
          if (y < side && (x < side || x >= 3 * side)) continue;
          const srcX = a * scale + x, srcY = b * scale + y;
          const p = ((v * scale + y) * w + u * scale + x) * 4;
          pixels[p] = 10 + (srcX >> 8) + 4 * (srcY >> 8);
          pixels[p + 1] = srcX;
          pixels[p + 2] = srcY;
          pixels[p + 3] = tga ? (i === 8 ? 29 : 126) : 255;
        }
      }
    }
    return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(w, height, pixels);
  }
  const j = je + 'slime/magmacube.png';
  for (const modern of [true, false]) {
    const opts = modern ? { java: '1.21.4', bedrock: '1.21.0' } : { java: '1.21.2', bedrock: '1.26.60' };
    const b = be + (modern ? 'slime/magmacube.tga' : 'slime/magmacube_v2.tga');
    const javaSheet = atlas(modern, false), bedrockSheet = atlas(!modern, true);
    same((await convert(true, { [j]: javaSheet }, opts)).out, b, bedrockSheet);
    same((await convert(false, { [b]: bedrockSheet }, opts)).out, j, javaSheet);
  }
}, 20000);

it('keeps all copies of magma PBR texels, rejects lossy overlap and ignores alpha on unused margins', async () => {
  const j = je + 'slime/magmacube', b = be + 'slime/magmacube';
  const opts = { java: '1.21.2', bedrock: '1.21.50' };
  const legacy = sheet(64, 32, 71), normal = sheet(64, 32, 34);
  const { out } = await convert(true, { [j + '_n.png']: normal, [j + '.png']: legacy }, opts);
  const packed = decodeImageToRgbaSync(out[b + '.tga'])!;
  const map = decodeImageToRgbaSync(out[b + '_normal.png'])!;
  for (const y of [1, 9]) {
    const i = (64 * y + 12) * 4;
    expect([...packed.rgba.slice(i, i + 4)]).toEqual([71, 12, 1, 126]);
    expect([...map.rgba.slice(i, i + 2)]).toEqual([34, 12]);
  }
  const bad = { [b + '.tga']: sheet(64, 64, 34, 255, true), [b + '_normal.png']: sheet(64, 64, 35) };
  for (const order of orders(bad)) {
    const reverse = await convert(false, order, opts);
    expect(Object.keys(reverse.out).some(p => p.includes('magmacube'))).toBe(false);
    expect(reverse.report.details.some(d => d.reason?.includes('shared'))).toBe(true);
  }
  const unused = sheet(64, 32, 25, (x, y) => {
    if (y === 31) return 29;
    if (y >= 16 && y < 24 && x < 16) return 29;
    return 126;
  }, true);
  const original = await convert(false, { [b + '.tga']: unused }, { ...opts, bedrock: '1.21.0' });
  expect(original.out[j + '.png']).toBeDefined();
});

it('keeps a compatible color atlas and reports the PBR conflict at shared magma faces', async () => {
  const j = je + 'slime/magmacube', b = be + 'slime/magmacube';
  const solid = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(255));
  for (const toBe of [true, false]) {
    const [src, dst] = toBe ? [j, b] : [b, j];
    const name = src + (toBe ? '_n.png' : '_normal.png');
    const opts = toBe ? { java: '1.21.4', bedrock: '1.21.0' } : { java: '1.21.2', bedrock: '1.21.50' };
    const normal = decodeImageToRgbaSync(sheet(64, 64, 19))!;
    normal.rgba[4 * (64 * 9 + 12)] = 132;
    const { out, report } = await convert(toBe, { [src + '.png']: solid, [name]: encodeRgbaToPngSync(64, 64, normal.rgba) }, opts);
    expect(out[dst + (toBe ? '.tga' : '.png')]).toBeDefined();
    expect(out[dst + (toBe ? '_normal.png' : '_n.png')]).toBeUndefined();
    expect(out[dst + '.texture_set.json']).toBeUndefined();
    expect(report.details.filter(d => d.filename === name && d.status === 'skipped' && d.warning && d.reason?.includes('shared'))).toHaveLength(1);
  }
});

for (const bedrock of ['1.20.0', '1.20.50']) {
  it('recovers untinted legacy wolf RGB under alpha zero using the matching opacity mask at ' + bedrock, async () => {
    const opts = { java: '1.20.0', bedrock };
    const base = 'wolf/wolf.png', tame = 'wolf/wolf_tame', trim = je + 'wolf/wolf_collar.png';
    const skin = sheet(192, 96, 21, x => x < 180 ? 255 : 0);
    const marker = sheet(192, 96, 39, (x, y) => x >= 85 && x < 90 && y <= 3 ? 255 : 0);
    const tga = decodeImageToRgbaSync(skin)!;
    const collar = decodeImageToRgbaSync(marker)!;
    for (let p = 0; p < tga.rgba.length; p += 4) {
      tga.rgba[p + 3] = collar.rgba[p + 3];
      if (collar.rgba[p + 3]) tga.rgba[p] = 39;
    }
    const packed = encodeRgbaToTgaSync(192, 96, tga.rgba);
    for (const order of orders({ [je + base]: skin, [je + tame + '.png']: skin, [trim]: marker })) {
      const { out } = await convert(true, order, opts);
      same(out, be + tame + '.tga', packed);
      same(out, be + base, skin);
    }
    for (const order of orders({ [be + tame + '.tga']: packed, [be + base]: skin })) {
      const { out } = await convert(false, order, opts);
      const recovered = decodeImageToRgbaSync(out[je + tame + '.png'])!.rgba;
      const layer = decodeImageToRgbaSync(out[trim])!.rgba;
      const p = 4 * 87;
      expect([...recovered.slice(0, 4)]).toEqual([21, 0, 0, 255]);
      expect(recovered[4 * 187 + 3]).toBe(0);
      expect([...layer.slice(p, p + 4)]).toEqual([39, 87, 0, 255]);
      expect(layer[3]).toBe(0);
    }
    for (const more of [{}, { [be + base]: sheet(64, 32, 19) }]) {
      const { out, report } = await convert(false, { [be + tame + '.tga']: packed, ...more }, opts);
      expect(out[je + tame + '.png'] ?? out[trim]).toBeUndefined();
      expect(report.details.some(d => d.warning && d.status === 'skipped')).toBe(true);
    }
  });
}

it.each([1, 2, 3, 4, 8, 16])('projects the visible cow muzzle onto the old flat head at %ix', async scale => {
  const w = 64 * scale;
  for (const forward of [false, true]) {
    const src = forward ? je + 'cow/temperate_cow.png' : be + 'cow/cow_v2.tga';
    const dest = (forward ? be : je) + 'cow/cow.png';
    const pixels = sheet(w, w, 66, (x, y) => y < w / 2 ? (x % 3 ? 255 : 0)
      : y >= 34 * scale && y < 37 * scale && x >= 2 * scale && x < 8 * scale ? 255 : 0, !forward);
    const { out, report } = await convert(forward, { [src]: pixels }, forward
      ? { java: '1.21.5', bedrock: '1.21.50' } : { java: '1.12.2' });
    const input = decodeImageToRgbaSync(pixels)!;
    expect(out[dest], dest).toBeDefined();
    const dst = decodeImageToRgbaSync(out[dest])!;
    expect([dst.width, dst.height]).toEqual([w, w / 2]);
    const source = new Uint32Array(input.rgba.buffer), actual = new Uint32Array(dst.rgba.buffer);
    let mismatches = 0;
    for (let i = 0; i < actual.length; i++) {
      const x = i % w, y = Math.floor(i / w);
      const nose = x >= 7 * scale && x < 13 * scale && y >= 11 * scale && y < 14 * scale;
      if (actual[i] !== source[nose ? i + (23 * w - 5) * scale : i]) mismatches++;
    }
    expect(mismatches).toBe(0);
    expect(report.details.find(d => d.filename === src)).toMatchObject({ status: 'converted', warning: true });
  }
});

it('projects only the winning muzzle material and warns on a texture set color alias', async () => {
  const src = be + 'cow/cow_v2', dest = je + 'cow/cow';
  const color = sheet(64, 64, 71, (x, y) => y < 32 || (x >= 2 && x < 8 && y >= 34 && y < 37) ? 255 : 0);
  const oldMap = be + 'cow/cow_normal.png';
  for (const input of orders({ [src + '.png']: color, [oldMap]: sheet(64, 32, 116) })) {
    const { out, report } = await convert(false, input, { java: '1.12.2' });
    expect(out[dest + '.png']).toBeDefined();
    expect(out[dest + '_n.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === oldMap)).toMatchObject({ status: 'skipped', warning: true });
  }
  const alias = be + 'cow/base.png';
  for (const size of [64, 128]) {
    const { out, report } = await convert(false, {
      [src + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'base', normal: 'bump' } }),
      [alias]: color, [be + 'cow/bump.png']: sheet(size, size, 116),
    }, { java: '1.12.2' });
    expect(report.details.find(d => d.filename === alias)).toMatchObject({ status: 'converted', warning: true });
    const normal = out[dest + '_n.png'];
    if (size !== 64) expect(normal).toBeUndefined();
    else {
      const img = decodeImageToRgbaSync(normal)!;
      // The normal's green channel encodes x. The front starts at x=2 and lands at x=7.
      expect([img.width, img.height, img.rgba[(11 * 64 + 7) * 4 + 1]]).toEqual([64, 32, 2]);
    }
  }
});

it('does not flatten a two-frame strip as a single Java cow', async () => {
  const src = je + 'cow/temperate_cow.png';
  const { out, report } = await convert(true, {
    [src]: sheet(64, 64, 32, (x, y) => y < 32 || (y >= 34 && y < 37 && x >= 2 && x < 8) ? 255 : 0),
    [src + '.mcmeta']: json({ animation: { height: 32 } }),
  }, { java: '1.21.5', bedrock: '1.21.50' });
  expect(out[be + 'cow/cow.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === src)).toMatchObject({ status: 'skipped', warning: true });
});

it('does not cut a custom or ambiguous cow skin or invent the missing muzzle faces', async () => {
  const src = be + 'cow/cow_v2.png', dst = je + 'cow/cow.png';
  for (const data of [sheet(64, 64, 43), sheet(64, 64, 44, (_, y) => y < 32 ? 255 : 0), sheet(96, 96, 45)]) {
    const { out, report } = await convert(false, { [src]: data }, { java: '1.12.2' });
    expect(out[dst]).toBeUndefined();
    expect(report.details.find(d => d.filename === src)).toMatchObject({ status: 'skipped', warning: true });
  }
  const flat = sheet(64, 32, 70);
  expect((await convert(true, { [dst]: flat }, { java: '1.12.2' })).out[src]).toBeUndefined();
  const custom = sheet(64, 64, 60);
  const { out } = await convert(false, {
    [src]: custom, 'models/entity/custom.geo.json': json({ 'geometry.cow.v2': { bones: [] } }),
  }, { java: '1.12.2' });
  same(out, je + 'cow/cow_v2.png', custom);
});

it('uses the worn shell reference on both sides of Java 1.21.2 independently of the icon', async () => {
  const shell = sheet(64, 32, 61);
  const b = 'textures/models/armor/turtle_1';
  for (const java of ['1.13.0', '1.21.0', '1.21.2', '1.21.4', '26.1.0']) {
    const j = ['1.13.0', '1.21.0'].includes(java)
      ? 'assets/minecraft/textures/models/armor/turtle_layer_1' : je + 'equipment/humanoid/turtle_scute';
    for (const [src, dst] of [[b, j], [j, b]]) {
      const toBedrock = src === j;
      const { out } = await convert(toBedrock, {
        [src + '.png']: shell, [src + (toBedrock ? '_n.png' : '_normal.png')]: sheet(64, 32, 120),
      }, { java });
      same(out, dst + '.png', shell);
      expect(out[dst + (toBedrock ? '_normal.png' : '_n.png')]).toBeDefined();
    }
  }
  const { out, report } = await convert(true, {
    [je + 'equipment/humanoid/turtle_scute.png']: shell,
    'assets/minecraft/models/equipment/turtle_scute.json': json({ layers: { humanoid: [{ texture: 'demo:helmet' }] } }),
  }, { java: '1.21.2' });
  expect(out[b + '.png']).toBeUndefined();
  expect(report.details.find(d => d.filename.endsWith('turtle_scute.png'))?.warning).toBe(true);
});

it('keeps only the armor alias bound by a custom model out of the vanilla slots', async () => {
  const base = je + 'equipment/humanoid/';
  const files = {
    'assets/minecraft/models/equipment/iron.json': json({ layers: { humanoid: [{ texture: 'plate' }] } }),
    'assets/minecraft/models/equipment/gold.json': json({ layers: { humanoid: [{ texture: 'other' }] } }),
    'assets/minecraft/optifine/cem/cow.jem': json({ texture: 'textures/entity/equipment/humanoid/other.png' }),
    [base + 'plate.png']: sheet(64, 32, 23), [base + 'other.png']: sheet(64, 32, 31),
  };
  const { out, report } = await convert(true, files, { java: '1.21.2' });
  same(out, 'textures/models/armor/iron_1.png', files[base + 'plate.png']);
  expect(out['textures/models/armor/gold_1.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === base + 'other.png')?.warning).toBe(true);
});

it.each(['1.21.2', '1.21.4'])('follows a single custom armor texture and its own normal in Java %s', async java => {
  const directory = 'assets/minecraft/' + (java === '1.21.2' ? 'models/' : '') + 'equipment/';
  const body = je + 'equipment/humanoid/iron';
  const horse = je + 'equipment/horse_body/iron';
  const plate = body.replace('minecraft', 'demo') + '_coat';
  const gear = horse + '_gear';
  const files = {
    [directory + 'iron.json']: json({ layers: {
      humanoid: [{ texture: 'demo:iron_coat' }], humanoid_leggings: [{ texture: 'iron' }],
      horse_body: [{ texture: 'minecraft:iron_gear' }],
    } }),
    [directory + 'gold.json']: json({ layers: {
      humanoid: [{ texture: 'gold' }], humanoid_leggings: [{ texture: 'gold' }], horse_body: [{ texture: 'gold' }],
    } }),
    [body + '.png']: sheet(64, 32, 11), [body + '_n.png']: sheet(64, 32, 12),
    [horse + '.png']: sheet(64, 64, 13), [horse + '_s.png']: sheet(64, 64, 14),
    [plate + '.png']: sheet(192, 96, 41), [plate + '_n.png']: sheet(192, 96, 128),
    [gear + '.png']: sheet(128, 128, 47),
    ['assets/minecraft/textures/models/armor/iron_layer_1.png']: sheet(64, 32, 19),
  };
  for (const order of orders(files)) {
    const { out, report } = await convert(true, order, { java });
    const target = 'textures/models/armor/iron_1';
    same(out, target + '.png', files[plate + '.png']);
    same(out, be + 'horse2/armor/horse_armor_iron.png', files[gear + '.png']);
    expect(out[target + '_normal.png']).toBeDefined();
    expect(out[be + 'horse2/armor/horse_armor_iron_mer.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === body + '.png')?.warning).toBe(true);
    expect(report.details.find(d => d.filename === directory + 'gold.json')?.warning).not.toBe(true);
    expect(report.details.filter(d => d.outputPath === target + '.png').map(d => d.filename)).toEqual([plate + '.png']);
  }
});

it('does not bind an ambiguous, shared or mismatched equipment alias to a vanilla slot', async () => {
  const dir = 'assets/minecraft/models/equipment/';
  const base = je + 'equipment/humanoid/';
  const layer = { texture: 'minecraft:plate' };
  for (const extra of [
    { [dir + 'gold.json']: json({ layers: { humanoid: [layer] } }) },
    { [dir + 'iron.json']: json({ layers: { humanoid: [layer, { texture: 'minecraft:gold' }] } }) },
    { [base + 'plate.png']: sheet(64, 64, 77) },
    { [base + 'plate.png.mcmeta']: json({ animation: {} }) },
  ]) {
    const files = {
      [dir + 'iron.json']: json({ layers: { humanoid: [layer] } }),
      [base + 'plate.png']: sheet(64, 32, 86), [base + 'iron.png']: sheet(64, 32, 67),
      [base + 'plate_n.png']: sheet(64, 32, 128), [base + 'diamond.png']: sheet(64, 32, 70), ...extra,
    };
    const { out, report } = await convert(true, files, { java: '1.21.2' });
    expect(out['textures/models/armor/iron_1.png']).toBeUndefined();
    expect(out['textures/models/armor/iron_1_normal.png']).toBeUndefined();
    same(out, 'textures/models/armor/diamond_1.png', files[base + 'diamond.png']);
    same(out, base.slice('assets/minecraft/'.length) + 'plate.png', files[base + 'plate.png']);
    for (const name of ['plate.png', 'iron.png', 'plate_n.png']) {
      expect(report.details.find(d => d.filename === base + name)?.warning).toBe(true);
    }
  }
});

it.each(['1.21.2', '1.21.4', '26.4.0'])('uses only the active equipment directory and role in Java %s', async java => {
  const old = 'assets/minecraft/models/equipment/iron.json', next = 'assets/minecraft/equipment/iron.json';
  const active = java === '1.21.2' ? old : next;
  const horse = je + 'equipment/horse_body/iron', body = je + 'equipment/humanoid/iron';
  const actual = be + 'horse2/armor/horse_armor_iron', armor = 'textures/models/armor/iron_1';
  const icon = 'assets/minecraft/textures/item/iron_chestplate.png';
  const def = (custom: string) => json({ layers: {
    horse_body: [{ texture: custom === 'horse' ? 'demo:different' : 'minecraft:iron' }],
    humanoid: [{ texture: custom === 'body' ? 'demo:different' : 'minecraft:iron' }],
  } });
  for (const role of ['horse', 'body', 'neither']) {
    const files = {
      [active]: def(role), [active === old ? next : old]: def(role === 'horse' ? 'body' : 'horse'),
      [active.replace('minecraft', 'demo')]: def('body'),
      [horse + '.png']: sheet(64, 64, 21), [horse + '_n.png']: sheet(64, 64, 128),
      [body + '.png']: sheet(64, 32, 22), [body + '_n.png']: sheet(64, 32, 128),
      [icon]: sheet(16, 16, 31),
    };
    for (const order of orders(files)) {
      const { out, report } = await convert(true, order, { java });
      for (const [kind, src, dst] of [['body', body, armor], ['horse', horse, actual]]) {
        if (role !== kind) {
          same(out, dst + '.png', files[src + '.png']);
          expect(out[dst + '_normal.png']).toBeDefined();
        } else {
          expect(out[dst + '.png'] ?? out[dst + '_normal.png'] ?? out[dst + '.texture_set.json']).toBeUndefined();
          same(out, src.slice('assets/minecraft/'.length) + '.png', files[src + '.png']);
          expect(report.details.find(d => d.filename === src + '.png')?.warning).toBe(true);
        }
      }
      same(out, 'textures/items/iron_chestplate.png', files[icon]);
      expect(report.details.filter(d => d.filename === active && d.status === 'skipped')).toHaveLength(1);
    }
  }
});

it('limits a custom equipment descriptor to its own llama carpet, not the animal or other colors', async () => {
  const files = {
    'assets/minecraft/models/equipment/red_carpet.json': json({ layers: { llama_body: [{ texture: 'demo:custom' }] } }),
    [je + 'llama/white.png']: sheet(128, 64, 4),
    [je + 'equipment/llama_body/red.png']: sheet(128, 64, 6),
    [je + 'equipment/llama_body/blue.png']: sheet(128, 64, 7),
  };
  const { out, report } = await convert(true, files, { java: '1.21.2' });
  expect(out[be + 'llama/decor/decor_red.png']).toBeUndefined();
  same(out, be + 'llama/decor/decor_blue.png', files[je + 'equipment/llama_body/blue.png']);
  same(out, be + 'llama/llama_white.png', files[je + 'llama/white.png']);
  expect(report.details.find(d => d.filename.endsWith('llama_body/red.png'))?.warning).toBe(true);
});

it('does not count missing worn armor slots, even when a lookup table has a later name', async () => {
  const base = 'textures/models/armor/';
  const body = sheet(64, 32, 31);
  for (const [java, missing, present] of [
    ['1.8.0', 'elytra', 'iron_1'],
    ['1.12.2', 'turtle_1', 'diamond_2'],
    ['1.15.0', 'netherite_1', 'turtle_1'],
    ['1.16.0', 'copper_2', 'netherite_1'],
    ['1.21.7', 'copper_1', 'netherite_2'],
    ['1.21.9', 'iron_baby', 'copper_1'],
    ['1.21.11', 'turtle_scute_baby', 'copper_2'],
  ]) {
    const absent = base + missing;
    const { report } = await convert(false, {
      [absent + '.png']: missing.endsWith('_baby') ? sheet(64, 64, 30) : body,
      [absent + '_normal.png']: body, [base + present + '.png']: body,
    }, { java });
    for (const suffix of ['.png', '_normal.png']) {
      expect(report.details.find(d => d.filename === absent + suffix), absent + suffix)
        .toMatchObject({ status: 'skipped', warning: true });
    }
    expect(report.details.find(d => d.filename === base + present + '.png')?.status).toBe('converted');
  }
  const { report } = await convert(true, {
    [je + 'equipment/humanoid/copper.png']: body,
    [je + 'equipment/humanoid_baby/iron.png']: sheet(64, 64, 33),
    [je + 'equipment/humanoid/iron.png']: body,
  }, { bedrock: '1.21.50' });
  expect(report.details.filter(d => d.status === 'skipped' && d.warning)).toHaveLength(2);
});

it('keeps the normal PNG priority for old horse and cow skins when a competing TGA exists', async () => {
  for (const [stem, side, height] of [['horse/horse_white', 128, 128], ['cow/cow', 64, 32], ['cow/cow_v2', 64, 64]] as const) {
    const alpha = (x: number, y: number) => y < 32 || (x >= 2 && x < 8 && y >= 34 && y < 37) ? 255 : 0;
    const files = {
      [be + stem + '.png']: sheet(side, height, 12, alpha),
      [be + stem + '.tga']: sheet(side, height, 27, alpha, true),
    };
    const path = je + stem.replace('_v2', '') + '.png';
    for (const input of orders(files)) {
      const { out, report } = await convert(false, input, { java: '1.12.2' });
      expect(decodeImageToRgbaSync(out[path])!.rgba[0]).toBe(12);
      expect(report.details.filter(d => d.outputPath === path && d.status === 'converted')).toHaveLength(1);
      expect(report.details.find(d => d.filename.endsWith('.tga')))
        .toMatchObject({ status: 'skipped', reason: 'PNG equivalent already present' });
    }
  }
});

it('selects only matching Bedrock legacy sheets for Java 1.12.2, including armor and baked jobs', async () => {
  const compatible = [
    ['horse/horse_white', 'horse2/horse_white', 128, 128],
    ['horse/armor/horse_armor_iron', 'horse2/armor/horse_armor_iron', 128, 128],
    ['cow/cow', 'cow/cow_v2', 64, 32],
    ['villager/villager', 'villager2/villager', 64, 64],
    ['zombie_villager/zombie_villager', 'zombie_villager2/zombie-villager', 64, 64],
    ['villager/farmer', 'villager2/professions/farmer', 64, 64],
    ['zombie_villager/zombie_farmer', 'zombie_villager2/professions/farmer', 64, 64],
  ] as const;
  const files: Files = {};
  for (const [old, current, w, h] of compatible) {
    files[be + old + '.png'] = sheet(w, h, 28, x => x % 2 ? 255 : 0);
    files[be + current + '.png'] = sheet(64, 64, 81);
  }
  files[be + 'cow/cow_v2_normal.png'] = sheet(64, 64, 111);
  files[be + 'zombie_villager2/zombie-villager_normal.png'] = sheet(64, 64, 112);
  for (const order of orders(files)) {
    const { out, report } = await convert(false, order, { java: '1.12.2', auto: true });
    for (const [old] of compatible) same(out, je + old + '.png', files[be + old + '.png']);
    expect(Object.keys(out).filter(p => p.startsWith(je) && !p.endsWith('/'))).toHaveLength(compatible.length);
    expect(report.skippedCount).toBe(Object.keys(files).length - compatible.length);
  }
});

it('keeps villager badges separate from the unsupported zombie villager badge layer', async () => {
  const levels = ['stone', 'iron', 'gold', 'emerald', 'diamond'];
  const files: Files = {};
  for (const level of levels) {
    files[je + 'villager/profession_level/' + level + '.png'] = sheet(64, 64, 31);
    files[je + 'zombie_villager/profession_level/' + level + '.png'] = sheet(64, 64, 95);
  }
  for (const java of ['1.14.0', '26.4.0']) {
    const { report, out } = await convert(true, files, { java });
    expect(report.skippedCount).toBe(5);
    for (const level of levels) {
      same(out, be + 'villager2/levels/level_' + level + '.png', files[je + 'villager/profession_level/' + level + '.png']);
      expect(report.details.find(d => d.filename === je + 'zombie_villager/profession_level/' + level + '.png'))
        .toMatchObject({ status: 'skipped', warning: true });
    }
  }
});

it('reports empty horse slots, unused clothing and version-specific zombie jobs separately', async () => {
  const outfit = be + 'zombie_villager/zombie_farmer.png';
  const garment = 'textures/models/armor/cloth_1.png';
  const none = [be + 'horse/horse_markings_none.png', be + 'horse/armor/horse_armor_none.png'];
  for (const java of ['1.8.0', '1.9.0', '1.12.2', '1.13.0', '1.14.0']) {
    const { report, out } = await convert(false, {
      [outfit]: sheet(64, 64, 18), [garment]: sheet(64, 32, 19),
      [none[0]]: sheet(16, 16, 21, 0), [none[1]]: sheet(16, 16, 22, 0),
    }, { java });
    for (const filename of none) {
      expect(report.details.find(d => d.filename === filename)).toMatchObject({ status: 'skipped', warning: true });
    }
    expect(report.details.find(d => d.filename === garment)?.warning).toBe(true);
    const hasJob = java !== '1.8.0' && java !== '1.14.0';
    expect(!!out['assets/minecraft/' + outfit]).toBe(hasJob);
    if (!hasJob) expect(report.details.find(d => d.filename === outfit)?.warning).toBe(true);
  }
});

it('keeps legacy dye layers as unverified and rejects the unused zombie path on Bedrock', async () => {
  const obsolete = je + 'zombie/zombie_villager.png';
  const leather = 'assets/minecraft/textures/models/armor/leather_layer_1';
  const { report } = await convert(true, {
    [obsolete]: sheet(64, 64, 17), [leather + '.png']: sheet(64, 32, 31),
    [leather + '_overlay.png']: sheet(64, 32, 32),
  }, { java: '1.12.2' });
  expect(report.details.find(d => d.filename === obsolete)).toMatchObject({ status: 'skipped', warning: true });
  for (const name of [leather + '.png', leather + '_overlay.png']) {
    expect(report.details.find(d => d.filename === name)).toMatchObject({ status: 'converted', warning: true });
  }
});

it('keeps the Java horse and village reworks separate and checks legacy layouts', async () => {
  const files = {
    [be + 'horse/horse_white.png']: sheet(128, 128, 21),
    [be + 'horse2/horse_white.png']: sheet(64, 64, 35),
    [be + 'villager/villager.png']: sheet(64, 64, 14),
    [be + 'villager2/villager.png']: sheet(64, 64, 37),
  };
  for (const java of ['1.13.0', '1.14.0']) {
    const { out } = await convert(false, files, { java });
    same(out, je + 'horse/horse_white.png', files[be + 'horse2/horse_white.png']);
    same(out, je + 'villager/villager.png', files[be + (java === '1.13.0' ? 'villager/' : 'villager2/') + 'villager.png']);
  }
  const { out, report } = await convert(false, {
    [be + 'horse/horse_white.png']: sheet(64, 64, 20),
    [be + 'horse/horse_zombie.png']: sheet(128, 128, 21),
    [be + 'villager/farmer.png']: sheet(64, 32, 22),
    [be + 'zombie/zombie_baby.png']: sheet(64, 64, 24),
    [be + 'phantom.tga']: sheet(64, 64, 27, 18, true),
    [be + 'zombie/zombie.png']: sheet(64, 32, 33),
  }, { java: '1.12.2' });
  expect(Object.keys(out).filter(p => p.startsWith(je) && !p.endsWith('/'))).toEqual([je + 'zombie/zombie.png']);
  expect(report.skippedCount).toBe(5);
  expect(report.details.find(d => d.filename.endsWith('zombie_baby.png'))?.reason).toMatch(/baby/i);
  expect(report.details.find(d => d.filename.endsWith('phantom.tga'))?.reason).toMatch(/phantom/i);
});

it.each(['1.8.0', '1.9.0', '1.13.0'])('rejects flattened villager skins across the Java village rework at %s', async java => {
  const j = je + (java === '1.8.0' ? 'zombie' : 'zombie_villager') + '/zombie_villager';
  const b = be + 'zombie_villager2/zombie-villager';
  for (const forward of [true, false]) {
    const stem = forward ? j : b;
    const input = {
      [stem + '.png']: sheet(64, 64, 61),
      [stem + (forward ? '_n.png' : '_normal.png')]: sheet(64, 64, 62),
      [forward ? je + 'villager/villager.png' : be + 'villager2/villager.png']: sheet(64, 64, 63),
      [forward ? je + 'villager/smith.png' : be + 'villager2/professions/toolsmith.tga']: sheet(64, 64, 64, 255, !forward),
      [forward ? je + 'witch.png' : be + 'witch.png']: sheet(64, 128, 65),
    };
    const { out, report } = await convert(forward, input, { java });
    expect(Object.keys(out).filter(p => p.includes('villager'))).toEqual([]);
    same(out, (forward ? be : je) + 'witch.png', input[(forward ? je : be) + 'witch.png']);
    expect(report.skippedCount).toBe(4);
    expect(report.details.some(d => d.warning && d.reason?.includes('villager'))).toBe(true);
  }
});

for (const forward of [true, false]) {
  it.each([
    ['1.9.0', 'shulker/endergolem', 'shulker/shulker_undyed', 64, 64],
    ['1.11.0', 'shulker/shulker_silver', 'shulker/shulker_silver', 64, 64],
    ['1.12.2', 'llama/decor/decor_silver', 'llama/decor/decor_silver', 128, 64],
    ['1.13.0', 'cat/siamese', 'cat/siamesecat', 64, 32],
    ['1.13.0', 'cat/red', 'cat/redtabby', 64, 32],
    ['1.13.0', 'cat/black', 'cat/tuxedo', 64, 32],
  ] as const)('resolves the legacy slot %s %s, JE source=' + forward, async (java, j, b, w, h) => {
    const src = (forward ? je + j : be + b) + '.png';
    const dst = (forward ? be + b : je + j) + '.png';
    const pixels = sheet(w * 3, h * 3, 32);
    const { out } = await convert(forward, { [src]: pixels }, { java });
    same(out, dst, pixels);
  });
}

it.each([
  [true, '26.4.0', '1.26.60', ['zombie/frostbite', 'zombie/frostbite_baby', 'illager/illusioner']],
  [true, '26.4.0', '1.21.50', ['wolf/wolf_black_baby', 'horse/donkey_baby', 'sniffer/snifflet', 'ghast/happy_ghast', 'skeleton/parched']],
  [true, '1.21.11', '1.20.50', ['nautilus/nautilus_baby', 'camel/camel_husk', 'wolf/wolf_black', 'breeze/breeze', 'skeleton/bogged']],
  [false, '26.3.0', '1.26.70', ['frostbite/frostbite', 'npc/npc_1', 'npc/npc_Kiosk_3', 'agent']],
  [false, '1.21.11', '1.26.70', ['horse2/horse_white_baby', 'zombie/husk_baby', 'bee/bee_nectar_baby', 'sulfur_cube/sulfur_cube_inner']],
  [false, '1.20.3', '1.26.50', ['wolf/wolf_black_angry', 'breeze/breeze_eyes', 'creaking/creaking', 'copper_golem/copper_golem']],
  [false, '1.13.0', '1.26.70', ['bee/bee', 'cat/white', 'axolotl/axolotl_blue', 'goat/goat', 'warden/warden', 'allay/allay']],
  [false, '1.8.0', '1.26.70', ['fish/tropical_b', 'dolphin', 'illager/evoker', 'shulker/shulker_red', 'zombie/drowned']],
] as const)('rejects unmatched vanilla slots once for JE source=%s %s/%s', async (forward, java, bedrock, paths) => {
  const root = forward ? je : be;
  const items = Object.fromEntries(paths.map(path => [root + path + '.png', sheet(64, 64, 43)]));
  const ordinary = sheet(16, 16, 75);
  const block = 'assets/minecraft/textures/' + (java === '1.8.0' ? 'blocks' : 'block') + '/stone.png';
  const stone = 'textures/blocks/stone.png';
  const unrelated = root + 'wolf/custom_baby.png';
  const normal = root + paths[0] + (forward ? '_n.png' : '_normal.png');
  for (const files of orders({ ...items, [normal]: sheet(64, 64, 95), [unrelated]: ordinary, [forward ? block : stone]: ordinary })) {
    const { out, report } = await convert(forward, files, { java, bedrock });
    const rejected = report.details.filter(d => d.status === 'skipped');
    expect(rejected.map(d => d.filename).sort()).toEqual([...Object.keys(items), normal].sort());
    expect(rejected.filter(d => d.warning && d.reason).length).toBe(paths.length + 1);
    expect(Object.keys(out).filter(p => !p.endsWith('/') && p.includes('/entity/'))).toEqual([(forward ? be : je) + 'wolf/custom_baby.png']);
    same(out, forward ? stone : block, ordinary);
  }
});

it('keeps explicit model bindings for non-vanilla backports and the separate nautilus baby sheet in 1.21.11', async () => {
  const name = be + 'nautilus/nautilus_baby.png';
  const files = {
    [name]: sheet(64, 64, 21),
    [be + 'zombie/zombie_baby.png']: sheet(32, 32, 44),
    'entity/extra.entity.json': json({ 'minecraft:client_entity': { description: {
      identifier: 'test:extra', textures: { default: 'textures/entity/zombie/zombie_baby' },
    } } }),
  };
  const { out } = await convert(false, files, { java: '1.21.11' });
  same(out, je + 'nautilus/nautilus_baby.png', files[name]);
  same(out, je + 'zombie/zombie_baby.png', files[be + 'zombie/zombie_baby.png']);
});

// Independent row unions of the rendered saddle, bridle, bits and reins.
// Position, color, partial alpha and the last subtexel of each face are checked.
function mountFixture(scale: number, camel: boolean, tag = 29) {
  const table = camel ? [
    [57,64,84,128], [64,70,28,42,56,66,85,103], [70,71,28,42,50,72,76,78,85,103],
    [71,72,21,49,50,72,76,78,85,103], [72,74,21,49,50,72,74,80,85,103],
    [74,75,21,49,50,72,85,103], [75,80,21,49,74,114], [80,85,21,49], [87,89,79,93],
    [89,106,27,57,79,93], [106,114,27,57,60,112], [114,116,27,57,103,117],
    [116,125,0,84,103,117], [125,128,0,84,92,128],
  ] : [
    [0,2,7,19,21,29,35,55], [2,5,7,31,35,55], [5,7,7,33,35,55],
    [7,9,0,26,29,55], [9,12,0,64], [12,18,26,64], [18,21,32,64],
  ];
  const side = (camel ? 128 : 64) * scale;
  const full = decodeImageToRgbaSync(sheet(side, side, 7))!.rgba;
  const saddle = new Uint8Array(full.length);
  const body = full.slice();
  let pixels = 0;
  for (const [y0, y1, ...xs] of table) {
    for (let y = y0 * scale; y < y1 * scale; y++) {
      for (let n = 0; n < xs.length; n += 2) {
        for (let x = xs[n] * scale; x < xs[n + 1] * scale; x++) {
          const i = (y * side + x) * 4;
          full[i] = tag + (x >> 8) + 8 * (y >> 8);
          full[i + 3] = (x + y) % 3 ? 255 : 157;
          saddle.set(full.subarray(i, i + 4), i);
          body.fill(0, i, i + 4);
          pixels++;
        }
      }
    }
  }
  expect(pixels).toBe((camel ? 4144 : 924) * scale * scale);
  const png = (bytes: Uint8Array) => encodeRgbaToPngSync(side, side, bytes);
  return { body: png(body), saddle: png(saddle), full: png(full) };
}

for (const camel of [false, true]) {
  it.each([1, 2, 3, 4, 8, 16])('places every riding face at %ix, camel=' + camel, async scale => {
    const { body, saddle, full } = mountFixture(scale, camel);
    const j = je + (camel ? 'camel/camel.png' : 'horse/horse_black.png');
    const b = be + (camel ? 'camel/camel.png' : 'horse2/horse_black.png');
    const equipment = je + 'equipment/' + (camel ? 'camel' : 'horse') + '_saddle/saddle.png';
    const versions = scale === 1 ? { java: '1.21.5', bedrock: '1.20.0' } : {};
    const toBE = await convert(true, { [equipment]: saddle, [j]: body }, versions);
    same(toBE.out, b, full);
    expect(toBE.report).toMatchObject({ convertedCount: 3, skippedCount: 0 });
    expect(toBE.out[be + 'saddle.png']).toBeUndefined();
    const toJE = await convert(false, { [b]: full }, versions);
    same(toJE.out, j, body);
    same(toJE.out, equipment, saddle);
    expect(toJE.report).toMatchObject({ convertedCount: 3, skippedCount: 0 });
  }, 30000);
}

const v2Tack = ['1.12.0', '1.14.0', '1.16.0'];
const oldTack = [...v2Tack, '1.18.0', '1.19.0'];

it.each(oldTack)('routes only the verified horse tack nets for Bedrock %s', async bedrock => {
  const { body, saddle, full } = mountFixture(1, false);
  const equipment = je + 'equipment/horse_saddle/saddle.png';
  const separate: Files = { [equipment]: saddle }, combined: Files = {};
  for (const coat of ['black', 'white', 'creamy', 'chestnut', 'brown', 'gray', 'darkbrown']) {
    separate[je + 'horse/horse_' + coat + '.png'] = body;
    combined[be + 'horse2/horse_' + coat + '.png'] = full;
  }
  for (const toBE of [true, false]) {
    for (const order of orders(toBE ? separate : combined)) {
      const { out, report } = await convert(toBE, order, { java: '1.21.5', bedrock, auto: true });
      for (const [path, png] of Object.entries(toBE ? combined : separate)) same(out, path, png);
      expect(out[be + 'saddle.png']).toBeUndefined();
      expect(report).toMatchObject({ convertedCount: 9, skippedCount: 0 });
      expect(report.details.filter(d => d.filename === equipment || d.outputPath === equipment)).toHaveLength(1);
      const warnings = report.details.filter(d => d.warning);
      if (v2Tack.includes(bedrock)) {
        expect(warnings).toHaveLength(7);
        for (const d of warnings) expect(d.reason).toMatch(/horse_v2.*visibility/i);
      } else expect(warnings).toHaveLength(0);
    }
  }
  const j = je + 'horse/horse_black.png', b = be + 'horse2/horse_black.png';
  const cow = je + 'cow/temperate_cow.png';
  const missing = await convert(true, { [j]: body, [cow]: sheet(64, 64, 9) }, { bedrock });
  same(missing.out, b, body);
  expect(missing.report.details.find(d => d.filename === j)?.reason).toMatch(/missing/i);
  expect(missing.report.details.find(d => d.filename === cow)?.reason).toMatch(/unverified/i);
  const legacy = await convert(false, { [b]: full }, { java: '1.21.4', bedrock });
  same(legacy.out, j, full);
  expect(legacy.out[equipment]).toBeUndefined();
});

it.each(v2Tack)('keeps the horse_v2 coat separate from the inactive 128px predecessor and custom controllers for %s', async bedrock => {
  const { body, full, saddle } = mountFixture(1, false);
  const current = be + 'horse2/horse_black.png', old = be + 'horse/horse_black.png';
  const skin = je + 'horse/horse_black.png', layer = je + 'equipment/horse_saddle/saddle.png';
  for (const order of orders({ [current]: full, [old]: sheet(128, 128, 87) })) {
    const { out, report } = await convert(false, order, { bedrock });
    same(out, skin, body);
    same(out, layer, saddle);
    expect(report.details.find(d => d.filename === old)?.reason).toMatch(/inactive/i);
  }
  const pack = { [current]: full, 'textures/blocks/stone.png': sheet(16, 16, 53) };
  const custom = await convert(false, { ...pack, 'render_controllers/horse.render_controllers.json': json({
    render_controllers: { 'controller.render.horse': { textures: ['Texture.custom'] } },
  }) }, { bedrock });
  same(custom.out, skin, full);
  expect(custom.out[layer]).toBeUndefined();
  for (const beta of [false, null]) {
    const { out } = await convert(false, pack, { bedrock, beta });
    expect(out[skin]).toBeUndefined();
    expect(out[layer]).toBeUndefined();
    expect(out['assets/minecraft/textures/block/stone.png']).toBeDefined();
  }
});

it('does not infer the horse tack renderer from an unlisted Bedrock minimum, custom binding or disabled model option', async () => {
  const { full } = mountFixture(1, false);
  const b = be + 'horse2/horse_black.png', j = je + 'horse/horse_black.png';
  const input = { [b]: full, 'textures/blocks/stone.png': sheet(16, 16, 15) };
  const equipment = je + 'equipment/horse_saddle/saddle.png';
  const unknown = await convert(false, input, { bedrock: '1.18.30', auto: true });
  same(unknown.out, j, full);
  expect(unknown.out[equipment]).toBeUndefined();
  expect(unknown.report.details.find(d => d.filename === b)?.reason).toMatch(/unverified/i);
  const custom = await convert(false, { ...input, 'entity/horse.entity.json': json({
    'minecraft:client_entity': { description: { identifier: 'minecraft:horse', textures: { default: b.slice(0, -4) } } },
  }) }, { bedrock: '1.19.0' });
  same(custom.out, j, full);
  expect(custom.out[equipment]).toBeUndefined();
  for (const beta of [false, null]) {
    const { out, report } = await convert(false, input, { bedrock: '1.18.0', beta });
    expect(out[j]).toBeUndefined();
    expect(out[equipment]).toBeUndefined();
    expect(report.skippedCount).toBe(1);
  }
});

it('resolves riding layers per species and a single shared horse saddle in either input order', async () => {
  const inputs: Files = {}, expected: Files = {};
  const horse = mountFixture(2, false);
  for (const coat of ['black', 'white', 'creamy', 'chestnut', 'brown', 'gray', 'darkbrown']) {
    inputs[je + 'horse/horse_' + coat + '.png'] = horse.body;
    expected[be + 'horse2/horse_' + coat + '.png'] = horse.full;
  }
  inputs[je + 'equipment/horse_saddle/saddle.png'] = horse.saddle;
  for (const [id, j, b] of [
    ['donkey', 'horse/donkey', 'horse2/donkey'], ['mule', 'horse/mule', 'horse2/mule'],
    ['skeleton_horse', 'horse/horse_skeleton', 'horse2/horse_skeleton'],
    ['zombie_horse', 'horse/horse_zombie', 'horse2/horse_zombie'],
    ['camel_husk', 'camel/camel_husk', 'camel_husk/camel_husk'],
  ]) {
    const images = mountFixture(2, id === 'camel_husk', 31 + Object.keys(inputs).length);
    inputs[je + j + '.png'] = images.body;
    inputs[je + 'equipment/' + id + '_saddle/saddle.png'] = images.saddle;
    expected[be + b + '.png'] = images.full;
  }
  for (const forward of [false, true]) {
    for (const order of orders(forward ? inputs : expected)) {
      const { out, report } = await convert(forward, order, { java: '1.21.11', bedrock: '1.26.50' });
      for (const [path, png] of Object.entries(forward ? expected : inputs)) same(out, path, png);
      expect(report.skippedCount).toBe(0);
      expect(report.convertedCount).toBe(forward ? 14 : 19);
      expect(report.details.filter(d => d.filename === je + 'equipment/horse_saddle/saddle.png' ||
        d.outputPath === je + 'equipment/horse_saddle/saddle.png')).toHaveLength(1);
    }
  }
});

it.each([...oldTack, '1.26.70'])('never resolves conflicting riding faces by ZIP order, or uses a stale PNG over the selected TGA in %s', async bedrock => {
  const { body, full } = mountFixture(1, false);
  const other = mountFixture(1, false, 77).full;
  const image = decodeImageToRgbaSync(full)!;
  const name = be + 'horse2/horse_black';
  for (const order of orders({
    [name + '.tga']: encodeRgbaToTgaSync(64, 64, image.rgba),
    [name + '.png']: other,
    [be + 'horse2/horse_white.png']: other,
  })) {
    const { out, report } = await convert(false, order, { bedrock });
    for (const c of ['black', 'white']) same(out, je + 'horse/horse_' + c + '.png', body);
    expect(out[je + 'equipment/horse_saddle/saddle.png']).toBeUndefined();
    expect(report.details.filter(d => d.warning && d.reason?.includes('Conflicting'))).toHaveLength(2);
    expect(report).toMatchObject({ skippedCount: 1, convertedCount: 3 });
  }
});

it('preserves a valid mount when separate riding equipment is missing, invalid or uses a custom layer', async () => {
  const { body, full, saddle } = mountFixture(2, false);
  const j = je + 'horse/mule.png', b = be + 'horse2/mule.png';
  const path = je + 'equipment/mule_saddle/saddle.png';
  for (const extra of [{}, { [path]: sheet(64, 64, 17) }, { [path]: sheet(128, 128, 31) },
    { [path]: saddle, 'assets/minecraft/equipment/saddle.json': json({ layers: { mule_saddle: [{ texture: 'test:custom' }] } }) }]) {
    const { out, report } = await convert(true, { [j]: body, ...extra });
    same(out, b, body);
    expect(out[be + 'saddle.png']).toBeUndefined();
    expect(report.details.some(d => d.warning)).toBe(true);
  }
  const legacy = await convert(false, { [b]: full }, { java: '1.21.4' });
  same(legacy.out, j, full);
  expect(legacy.out[path]).toBeUndefined();
  const custom = await convert(false, { [b]: full, 'entity/mule.entity.json': json({
    'minecraft:client_entity': { description: { identifier: 'minecraft:mule', textures: { default: 'textures/entity/horse2/mule' } } },
  }) });
  same(custom.out, j, full);
  expect(custom.out[path]).toBeUndefined();
});

it('compares shared riding colors by visible pixels and selects hidden RGB consistently', async () => {
  const { full } = mountFixture(1, false);
  const variant = (tag: number) => {
    const { rgba } = decodeImageToRgbaSync(full)!;
    rgba.set([tag, 4, 3, 0], 7 * 4);
    return encodeRgbaToPngSync(64, 64, rgba);
  };
  for (const files of orders({ [be + 'horse2/horse_black.png']: variant(91), [be + 'horse2/horse_white.png']: variant(38) })) {
    const { out, report } = await convert(false, files);
    const path = je + 'equipment/horse_saddle/saddle.png';
    expect(out[path]).toBeDefined();
    expect(Array.from(decodeImageToRgbaSync(out[path])!.rgba.slice(28, 32))).toEqual([91, 4, 3, 0]);
    expect(report.details.filter(d => d.outputPath === path)).toHaveLength(1);
  }
});

for (const camel of [false, true]) {
  it.each(camel ? ['1.26.70'] : [...oldTack, '1.26.70'])('uses the same riding faces for PBR maps and color in both orders for %s, camel=' + camel, async version => {
    const { body, saddle, full } = mountFixture(3, camel);
    const j = je + (camel ? 'camel/camel' : 'horse/horse_gray');
    const b = be + (camel ? 'camel/camel' : 'horse2/horse_gray');
    const equipment = je + 'equipment/' + (camel ? 'camel' : 'horse') + '_saddle/saddle';
    const w = (camel ? 128 : 64) * 3;
    const offset = ((camel ? 63 : 9) * 3 * w + (camel ? 112 : 50) * 3 + 2) * 4;
    const channel = (bytes: Uint8Array, index: number) => decodeImageToRgbaSync(bytes)!.rgba[index];
    const input = {
      [j + '.png']: body, [j + '_n.png']: sheet(w, w, 48), [j + '_s.png']: sheet(w, w, 53),
      [equipment + '.png']: saddle, [equipment + '_n.png']: sheet(w, w, 61), [equipment + '_s.png']: sheet(w, w, 76),
    };
    for (const order of orders(input)) {
      // Old targets cannot read the material. Still exercise the reverse import
      // of packs that already supply the same channels as newer releases.
      const { out, report } = await convert(true, order, { bedrock: v2Tack.includes(version) ? '1.18.0' : version });
      same(out, b + '.png', full);
      expect(channel(out[b + '_normal.png'], offset)).toBe(camel ? 62 : 61);
      expect(channel(out[b + '_normal.png'], 0)).toBe(48);
      expect(channel(out[b + '_mer.png'], offset + 2)).toBe(255 - (camel ? 77 : 76));
      expect(channel(out[b + '_mer.png'], 2)).toBe(202);
      expect(report.skippedCount).toBe(0);
      for (const suffix of ['_n.png', '_s.png']) {
        expect(report.details.filter(d => d.filename === equipment + suffix && d.status === 'converted')).toHaveLength(1);
      }
      const bedrock = Object.fromEntries(Object.entries(out).filter(([path]) => path.startsWith(b)));
      for (const reversed of orders(bedrock)) {
        const back = await convert(false, reversed, { bedrock: version });
        expect(channel(back.out[equipment + '_n.png'], offset)).toBe(camel ? 62 : 61);
        expect(channel(back.out[equipment + '_s.png'], offset)).toBe(camel ? 77 : 76);
        expect(channel(back.out[j + '_n.png'], 0)).toBe(48);
        expect(channel(back.out[j + '_s.png'], 0)).toBe(53);
        expect(back.report.details.filter(d => d.outputPath === equipment + '_n.png')).toHaveLength(1);
      }
    }
    const off = await convert(true, input, { bedrock: version, pbr: false });
    same(off.out, b + '.png', full);
    expect(Object.keys(off.out).filter(k => /_(?:normal|mer|heightmap)\.png$/.test(k))).toHaveLength(0);
  }, 30000);
}

it('refuses different riding map resolutions and unresolved shared material conflicts', async () => {
  const { body, saddle, full } = mountFixture(1, false);
  const j = je + 'horse/horse_gray', b = be + 'horse2/horse_gray', other = be + 'horse2/horse_white';
  const equipment = je + 'equipment/horse_saddle/saddle';
  const input = {
    [j + '.png']: body, [j + '_n.png']: sheet(64, 64, 32),
    [equipment + '.png']: saddle, [equipment + '_n.png']: sheet(128, 128, 57),
  };
  for (const order of orders(input)) {
    const { out, report } = await convert(true, order);
    same(out, b + '.png', full);
    expect(report.details.filter(d => d.filename === equipment + '_n.png' && d.status === 'skipped' && d.warning)).toHaveLength(1);
  }
  for (const order of orders({
    [b + '.png']: full, [b + '_normal.png']: sheet(64, 64, 32), [other + '.png']: full, [other + '_normal.png']: sheet(64, 64, 97),
  })) {
    const { out, report } = await convert(false, order);
    same(out, equipment + '.png', saddle);
    expect(out[equipment + '_n.png']).toBeUndefined();
    expect(out[j + '_n.png']).toBeDefined();
    expect(report.details.some(d => d.warning && d.reason?.includes('saddle'))).toBe(true);
  }
});

it.each(['1.20.0', '1.20.80', '1.21.50', '1.26.60', '1.26.70'])('does not map the unused saddle to camel husk in %s', async bedrock => {
  const files = {
    [be + 'saddle.png']: sheet(64, 32, 62),
    [be + 'saddle.tga']: sheet(64, 32, 24, 255, true),
    [be + 'saddle.texture_set.json']: json({ 'minecraft:texture_set': { color: 'saddle', normal: 'sign_normal' } }),
    [be + 'sign.png']: sheet(64, 32, 80),
    [be + 'sign_normal.png']: sheet(64, 32, 96),
  };
  for (const order of orders(files)) {
    const { out, report } = await convert(false, order, { java: '26.3.0', bedrock });
    expect(Object.keys(out).filter(k => k.includes('saddle'))).toHaveLength(0);
    same(out, je + 'signs/oak.png', files[be + 'sign.png']);
    expect(out[je + 'signs/oak_n.png']).toBeDefined();
    expect(report.skippedCount).toBe(3);
    for (const p of Object.keys(files).filter(k => k.includes('saddle'))) {
      expect(report.details.filter(d => d.filename === p && d.warning && d.status === 'skipped')).toHaveLength(1);
    }
  }
});

it('uses the white wither armor and never substitutes an unsupported state or empty overlay', async () => {
  const path = je + 'wither/wither_armor.png';
  const white = be + 'wither_boss/wither_armor_white.png';
  const armor = sheet(192, 192, 18);
  const forward = await convert(true, { [path]: armor });
  same(forward.out, white, armor);
  expect(forward.out[be + 'wither_boss/wither_armor_blue.png']).toBeUndefined();
  const extras = [
    'wither_boss/wither_armor_blue', 'warden/warden_tendrils', 'copper_golem/copper_golem_flower',
    'sulfur_cube/sulfur_cube_tnt', 'iron_golem/cracked_none', 'horse2/horse_markings_none',
    'horse2/armor/horse_armor_none', 'llama/decor/decor_none', 'villager2/professions/unskilled',
    'zombie_villager2/professions/unskilled',
  ];
  const other = Object.fromEntries(extras.map(k => [be + k + '.png', sheet(64, 32, 17)]));
  for (const files of orders({ [white]: armor, ...other })) {
    const { out, report } = await convert(false, files);
    same(out, path, armor);
    expect(report.details.filter(d => d.status === 'skipped' && d.warning)).toHaveLength(extras.length);
    expect(report.convertedCount).toBe(2);
  }
});

function extraSkin(scale: number, type: 'cat' | 'kitten' | 'strider', tag = 53) {
  const baby = type === 'kitten', cat = type !== 'strider';
  const w = (baby ? 32 : 64) * scale, h = (cat ? 32 : 128) * scale;
  const base = decodeImageToRgbaSync(sheet(w, h, 13))!.rgba;
  const layer = new Uint8Array(base.length), worn = base.slice();
  for (let p = 0; p < base.length; p += 4) {
    const u = Math.floor(p / 4 % w / scale), v = Math.floor(p / 4 / w / scale);
    const dyed = !cat ? (u >= 17 && u < 33 && v >= 6 && v < 18)
      : baby ? (v === 13 && u >= 7 && u < 11) || (v >= 15 && v < 18 && (u === 5 || u === 12)) || (v === 17 && u > 5 && u < 12)
      : (v === 3 && u >= 26 && u < 30) || (v === 6 && ((u >= 20 && u < 24) || (u >= 32 && u < 40)));
    if (u === 0 && v === 0) base[p + 3] = worn[p + 3] = 0;
    else if (dyed) {
      worn[p] = tag;
      layer.set(worn.subarray(p, p + 4), p);
    } else if (cat) worn[p + 3] = baby ? 1 : 4;
  }
  return {
    base: encodeRgbaToPngSync(w, h, base),
    layer: encodeRgbaToPngSync(w, h, layer),
    worn: (cat ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(w, h, worn),
  };
}

it.each([1, 2, 3, 4, 8, 16])('preserves the ordinary and secondary skin at %ix in both editions', async scale => {
  const adult = extraSkin(scale, 'cat'), kitten = extraSkin(scale, 'kitten'), strider = extraSkin(scale, 'strider');
  const java = {
    [je + 'cat/cat_collar.png']: adult.layer, [je + 'cat/cat_siamese.png']: adult.base,
    [je + 'cat/cat_collar_baby.png']: kitten.layer, [je + 'cat/cat_siamese_baby.png']: kitten.base,
    [je + 'equipment/strider_saddle/saddle.png']: strider.layer, [je + 'strider/strider_cold.png']: strider.base,
  };
  const bedrock = {
    [be + 'cat/siamesecat_tame.tga']: adult.worn, [be + 'cat/siamesecat.png']: adult.base,
    [be + 'cat/siamese_tame_baby.tga']: kitten.worn, [be + 'cat/siamese_baby.png']: kitten.base,
    [be + 'strider/strider_suffocated_saddled.png']: strider.worn, [be + 'strider/strider_suffocated.png']: strider.base,
  };
  for (const forward of [true, false]) {
    const { out, report } = await convert(forward, forward ? java : bedrock);
    for (const [path, bytes] of Object.entries(forward ? bedrock : java)) same(out, path, bytes);
    expect(report).toMatchObject({ convertedCount: forward ? 8 : 7, skippedCount: 0 });
  }
}, 30000);

it.each([false, true])('uses one shared collar or rejects competing secondary skins, conflict=%s', async conflict => {
  const { base, layer, worn } = extraSkin(2, 'cat');
  const other = extraSkin(2, 'cat', 98);
  const body = [be + 'cat/allblackcat.png', be + 'cat/white.png'];
  const tame = [be + 'cat/allblackcat_tame.tga', be + 'cat/white_tame.tga'];
  const collar = je + 'cat/cat_collar.png';
  const versions = { java: '1.14.0', bedrock: '1.20.0' };
  for (const files of orders({ [body[0]]: base, [tame[0]]: worn, [tame[1]]: conflict ? other.worn : worn, [body[1]]: base })) {
    const { out, report } = await convert(false, files, versions);
    same(out, je + 'cat/all_black.png', base);
    same(out, je + 'cat/white.png', base);
    if (!conflict) same(out, collar, layer);
    else expect(out[collar]).toBeUndefined();
    expect(report).toMatchObject({ convertedCount: conflict ? 3 : 4, skippedCount: conflict ? 2 : 0 });
    for (const file of tame) expect(report.details.filter(d => d.filename === file)).toHaveLength(1);
  }
  const j = { [je + 'cat/white.png']: base, [je + 'cat/all_black.png']: base, [collar]: layer };
  for (const files of orders(j)) {
    const { out, report } = await convert(true, files, versions);
    for (const p of tame) same(out, p, worn);
    expect(report.details.filter(d => d.filename === collar && d.status === 'converted')).toHaveLength(1);
  }
});

it('rejects missing, mixed density or ambiguous secondary skins without changing the normal color', async () => {
  const cat = extraSkin(1, 'cat'), hot = extraSkin(1, 'strider');
  const a = je + 'cat/cat_white.png', s = je + 'strider/strider.png';
  const collar = je + 'cat/cat_collar.png', saddle = je + 'strider/strider_saddle.png';
  const input = {
    [a]: cat.base, [collar]: extraSkin(2, 'cat').layer,
    [s]: hot.base, [je + 'equipment/strider_saddle/saddle.png']: sheet(64, 128, 61, 253),
  };
  const result = await convert(true, input);
  same(result.out, be + 'cat/white.png', cat.base);
  same(result.out, be + 'strider/strider.png', hot.base);
  expect(result.report.skippedCount).toBe(2);
  expect(result.report.details.filter(d => d.warning).length).toBeGreaterThanOrEqual(2);
  expect(Object.keys(result.out).filter(k => k.includes('saddle') || k.includes('tame'))).toHaveLength(0);
  const reverse = await convert(false, { [be + 'cat/white_tame.tga']: cat.worn, [be + 'strider/strider_saddled.png']: hot.worn });
  expect(reverse.report.convertedCount).toBe(0);
  expect(Object.keys(reverse.out)).toHaveLength(0);
  const old = await convert(true, { [s]: hot.base, [saddle]: hot.layer }, { java: '1.16.0', bedrock: '1.20.0' });
  same(old.out, be + 'strider/strider_saddled.png', hot.worn);
});

for (const forward of [true, false]) {
  it.each(['matched', 'missing', 'density'])('checks PBR against the emitted mob even on a direct path, %s, JE source=' + forward, async state => {
    const stem = 'allay/allay';
    const src = (forward ? je : be) + stem, dst = (forward ? be : je) + stem;
    const normal = src + (forward ? '_n.png' : '_normal.png');
    const spec = src + (forward ? '_s.png' : '_mer.png');
    const color = sheet(96, 96, 17);
    const w = state === 'density' ? 32 : 96;
    const stone = (forward ? 'assets/minecraft/textures/block/' : 'textures/blocks/') + 'stone';
    const stoneOut = (forward ? 'textures/blocks/' : 'assets/minecraft/textures/block/') + 'stone';
    const input = {
      [normal]: sheet(w, w, 117), [spec]: sheet(w, w, 29),
      ...(state === 'missing' ? {} : { [src + '.png']: color }),
      [stone + '.png']: sheet(16, 16, 52),
      [stone + (forward ? '_n.png' : '_normal.png')]: sheet(16, 16, 129),
    };
    for (const files of orders(input)) {
      const { out, report } = await convert(forward, files);
      const good = state === 'matched';
      expect(!!out[dst + (forward ? '_normal.png' : '_n.png')]).toBe(good);
      expect(!!out[dst + (forward ? '_mer.png' : '_s.png')]).toBe(good);
      if (forward) expect(!!out[dst + '.texture_set.json']).toBe(good);
      if (state !== 'missing') same(out, dst + '.png', color);
      else expect(out[dst + '.png']).toBeUndefined();
      for (const path of [normal, spec]) {
        const details = report.details.filter(d => d.filename === path);
        expect(details).toHaveLength(1);
        expect(details[0].status).toBe(good ? 'converted' : 'skipped');
        if (!good) expect(details[0].warning).toBe(true);
      }
      expect(out[stoneOut + (forward ? '_normal.png' : '_n.png')]).toBeDefined();
    }
  });
}

it('uses the actual mob alias dimensions, never an invented uniform grid, and keeps a shared normal map', async () => {
  const set = be + 'allay/allay.texture_set.json', color = be + 'allay/alternate.tga';
  const stone = 'textures/blocks/stone', map = stone + '_normal.png';
  const dest = je + 'allay/allay';
  for (const uniform of [true, false]) {
    const files = {
      [set]: json({ 'minecraft:texture_set': { color: uniform ? [80, 90, 72, 255] : 'alternate', normal: stone + '_normal' } }),
      ...(!uniform && { [color]: sheet(32, 32, 34, 255, true) }),
      [map]: sheet(32, 32, 96), [stone + '.png']: sheet(32, 32, 28),
      [stone + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'stone', normal: 'stone_normal' } }),
    };
    for (const input of orders(files)) {
      const { out, report } = await convert(false, input);
      expect(!!out[dest + '.png']).toBe(!uniform);
      expect(!!out[dest + '_n.png']).toBe(!uniform);
      expect(out['assets/minecraft/textures/block/stone_n.png']).toBeDefined();
      expect(report.details.filter(d => d.filename === map && d.status === 'skipped')).toHaveLength(0);
      if (uniform) expect(report.details.find(d => d.filename === set)).toMatchObject({ status: 'skipped', warning: true });
    }
  }
});

for (const forward of [true, false]) {
  it('does not let PBR bypass a complete adult drowned color atlas, JE source=' + forward, async () => {
    const j = je + 'zombie/drowned', b = be + 'zombie/drowned';
    const color = forward
      ? { [j + '.png']: sheet(64, 64, 3), [j + '_outer_layer.png']: sheet(64, 64, 9) }
      : { [b + '.tga']: sheet(64, 64, 7, 255, true), [b + '.png']: sheet(64, 64, 41) };
    const maps = forward
      ? { [j + '_outer_layer_n.png']: sheet(64, 64, 74), [j + '_s.png']: sheet(64, 64, 80) }
      : { [b + '_mer.png']: sheet(64, 64, 80), [b + '.texture_set.json']: json({
        'minecraft:texture_set': { color: 'drowned', metalness_emissive_roughness: 'drowned_mer' },
      }) };
    const settings = { java: '26.3.0', bedrock: '1.26.60' };
    const expected = await convert(forward, color, settings);
    const target = forward ? [b + '.tga'] : [j + '.png', j + '_outer_layer.png'];
    for (const order of orders({ ...color, ...maps })) {
      const { out, report } = await convert(forward, order, settings);
      expect(Object.keys(out).filter(p => p.includes('drowned')).sort()).toEqual(target);
      for (const path of target) same(out, path, expected.out[path]);
      for (const path of Object.keys(maps)) {
        expect(report.details.filter(d => d.filename === path)).toEqual([
          expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringMatching(/drowned PBR/) }),
        ]);
      }
    }
  });
}

it.each(v2Tack)('keeps the horse color and archives LabPBR channels before Bedrock texture sets in %s', async bedrock => {
  const { body, full, saddle } = mountFixture(1, false);
  const j = je + 'horse/horse_black', gear = je + 'equipment/horse_saddle/saddle';
  const b = be + 'horse2/horse_black';
  const maps = { [j + '_n.png']: sheet(64, 64, 25), [j + '_s.png']: sheet(64, 64, 99),
    [gear + '_n.png']: sheet(64, 64, 74), [gear + '_s.png']: sheet(64, 64, 85) };
  for (const order of orders({ [j + '.png']: body, [gear + '.png']: saddle, ...maps })) {
    const { out, report } = await convert(true, order, { java: '1.21.5', bedrock });
    same(out, b + '.png', full);
    expect(Object.keys(out).filter(p => p.startsWith(b))).toEqual([b + '.png']);
    expect(report.skippedCount).toBe(4);
    for (const [key, bytes] of Object.entries(maps)) {
      expect(out['packbridge-originals/' + key]).toEqual(bytes);
      expect(report.details.filter(d => d.filename === key)).toEqual([
        expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringContaining('1.16.100') }),
      ]);
    }
  }
});

it.each(['1.26.50', '1.26.60', '1.26.70'])('selects the referenced riptide layer before resolving competing formats on %s', async bedrock => {
  const path = be + 'trident_riptide';
  for (const bad of [false, true]) {
    const input = { [path + '.png']: sheet(64, 64, 31), [path + '.tga']: bad ? new Uint8Array(2) : sheet(64, 64, 71, 127, true) };
    for (const files of orders(input)) {
      const { out, report } = await convert(false, files, { bedrock, java: '1.16.2' });
      same(out, je + 'trident_riptide.png', input[path + (bad ? '.png' : '.tga')]);
      const other = path + (bad ? '.tga' : '.png');
      expect(out['packbridge-originals/' + other]).toEqual(input[other]);
      expect(report.details.filter(d => d.filename === other)).toMatchObject([{ status: 'skipped', warning: true }]);
    }
  }
});

it('keeps both competing riptide originals if there is no verified reference', async () => {
  const path = be + 'trident_riptide';
  const input = { [path + '.png']: sheet(64, 64, 31), [path + '.tga']: sheet(64, 64, 71, 127, true) };
  const { out, report } = await convert(false, { ...input, 'textures/blocks/stone.png': sheet(16, 16, 9) },
    { bedrock: '1.21.50', java: '1.16.2' });
  expect(out[je + 'trident_riptide.png']).toBeUndefined();
  for (const [name, bytes] of Object.entries(input)) {
    expect(out['packbridge-originals/' + name]).toEqual(bytes);
    expect(report.details.find(d => d.filename === name)).toMatchObject({ status: 'skipped', warning: true });
  }
});
