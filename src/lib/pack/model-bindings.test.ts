import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodeImageToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

const je = 'assets/minecraft/textures/entity/';
const be = 'textures/entity/';
const javaPig = je + 'piglin/zombified_piglin';
const bedrockPig = be + 'piglin/zombie_piglin';
const oldPig = be + 'pig/pigzombie';
const javaBlaze = je + 'blaze/blaze';
const bedrockBlaze = be + 'blaze';
const json = (value: unknown) => strToU8(JSON.stringify(value));
type Files = Record<string, Uint8Array>;

function image(width: number, height: number, tag: number, tga = false, alpha = 255) {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = Math.floor(i / width);
    pixels[4 * i] = tag + (x >> 8) + 4 * (y >> 8);
    pixels[4 * i + 1] = x;
    pixels[4 * i + 2] = y;
    pixels[4 * i + 3] = (x + 3 * y) % 11 ? alpha : 0;
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, pixels);
}

async function run(toBedrock: boolean, files: Files, engine = 70, model: boolean | null = true, pbr = true) {
  const pack = toBedrock
    ? { ...files, 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Test' } }) }
    : { 'manifest.json': json({ format_version: 2, header: { name: 'Test', min_engine_version: [1, 26, engine] } }), ...files };
  const { buffer, report } = await convertBuffer(zipSync(pack, { level: 0 }).slice().buffer, 'input.zip', {
    direction: toBedrock ? 'java-to-bedrock' : 'bedrock-to-java',
    javaVersionId: '26.4.0', bedrockVersionId: '1.26.' + engine,
    ...(model === null ? {} : { enableModelConversion: model }),
    enableGuiConversion: false, enablePbrConversion: pbr, enableAudioReencode: false,
  });
  const out = unzipSync(buffer);
  if (toBedrock && out['textures/textures_list.json']) {
    expect(JSON.parse(new TextDecoder().decode(out['textures/textures_list.json']))).toEqual(
      Object.keys(out).filter(p => /\.(png|tga)$/i.test(p)).sort());
  }
  expect(report.errorCount).toBe(0);
  return { report, out };
}

const orders = (files: Files) => [files, Object.fromEntries(Object.entries(files).reverse())];
function samePixels(out: Files, path: string, expected: Uint8Array) {
  expect(out[path], path).toBeDefined();
  const actual = decodeImageToRgbaSync(out[path])!;
  const source = decodeImageToRgbaSync(expected)!;
  expect([actual.width, actual.height], path).toEqual([source.width, source.height]);
  expect(Buffer.from(actual.rgba).equals(Buffer.from(source.rgba)), path).toBe(true);
}

for (const engine of [60, 70]) {
  for (const toBedrock of [true, false]) {
    it('routes standard adult and baby sheets and the matching PBR in 1.26.' + engine + ', toBedrock=' + toBedrock, async () => {
      const pairs = [
        [javaPig, bedrockPig], [javaPig + '_baby', bedrockPig + '_baby'],
        [je + 'cow/mooshroom_red', be + 'cow/mooshroom_v2'], [je + 'cow/mooshroom_brown', be + 'cow/brown_mooshroom_v2'],
        [je + 'bat/bat', be + 'bat_v2'], [je + 'piglin/piglin', be + 'piglin/piglin'],
        [je + 'piglin/piglin_baby', be + 'piglin/piglin_baby'], [je + 'piglin/piglin_brute', be + 'piglin/piglin_brute'],
      ];
      const input: Files = {};
      const outputs: Files = {};
      for (const [i, pair] of pairs.entries()) {
        const [src, dst] = toBedrock ? pair : [...pair].reverse();
        const w = src.includes('/bat') ? 32 : 64;
        input[src + '.png'] = outputs[dst + '.png'] = image(w, w, i + 1);
        input[src + '.tga'] = image(w, w, 90, true);
        input[src + (toBedrock ? '_n.png' : '_normal.png')] = image(w, w, 120);
      }
      for (const files of orders(input)) {
        const { out, report } = await run(toBedrock, files, engine);
        for (const [target, expected] of Object.entries(outputs)) {
          samePixels(out, target, expected);
          expect(out[target.replace('.png', toBedrock ? '_normal.png' : '_n.png')], target).toBeDefined();
          expect(report.details.filter(d => d.outputPath === target && d.status === 'converted')).toHaveLength(1);
        }
        expect(out[oldPig + '.png']).toBeUndefined();
      }
    });

    it('keeps Blaze head and all twelve rods at source resolution in 1.26.' + engine + ', toBedrock=' + toBedrock, async () => {
      const [src, dst] = toBedrock ? [javaBlaze, bedrockBlaze] : [bedrockBlaze, javaBlaze];
      const input = {
        [src + (toBedrock ? '.png' : '.tga')]: image(192, 96, 22, !toBedrock, toBedrock ? 255 : 90),
        [src + (toBedrock ? '_n.png' : '_normal.png')]: image(192, 96, 125),
      };
      for (const files of orders(input)) {
        const { out } = await run(toBedrock, files, engine);
        samePixels(out, dst + (toBedrock ? '.tga' : '.png'), image(192, 96, 22, false, toBedrock ? 90 : 255));
        expect(out[dst + (toBedrock ? '_normal.png' : '_n.png')]).toBeDefined();
        expect(out[dst + (toBedrock ? '.png' : '.tga')]).toBeUndefined();
      }
    });
  }

  it('uses only the active sheet and never its predecessor’s maps for 1.26.' + engine, async () => {
    const triples = [
      ['pig/pigzombie', 'piglin/zombie_piglin', 'piglin/zombified_piglin'],
      ['cow/mooshroom', 'cow/mooshroom_v2', 'cow/mooshroom_red'],
      ['cow/brown_mooshroom', 'cow/brown_mooshroom_v2', 'cow/mooshroom_brown'],
      ['bat', 'bat_v2', 'bat/bat'], ['villager/villager', 'villager2/villager', 'villager/villager'],
      ...['brown', 'white', 'creamy', 'chestnut', 'black', 'gray', 'darkbrown', 'markings_white',
        'markings_whitefield', 'markings_whitedots', 'markings_blackdots', 'skeleton', 'zombie']
        .map(name => ['horse/horse_' + name, 'horse2/horse_' + name, 'horse/horse_' + name]),
      ['horse/mule', 'horse2/mule', 'horse/mule'], ['horse/donkey', 'horse2/donkey', 'horse/donkey'],
    ];
    const input: Files = {};
    for (const [old, current] of triples) {
      const side = old === 'bat' ? 32 : 64;
      input[be + old + '.png'] = image(side, old.startsWith('pig/') ? 32 : side, 33);
      input[be + old + '_normal.png'] = image(side, side, 126);
      input[be + current + '.tga'] = image(side, side, 77, true);
    }
    for (const files of orders(input)) {
      const { out, report } = await run(false, files, engine);
      for (const [old, current, target] of triples) {
        const file = je + target + '.png';
        expect(out[file], current).toBeDefined();
        expect(decodeImageToRgbaSync(out[file])?.rgba[0], current).toBe(77);
        expect(out[je + target + '_n.png'], current).toBeUndefined();
        expect(report.details.filter(d => d.status === 'converted' && d.outputPath === file).map(d => d.filename)).toEqual([be + current + '.tga']);
        for (const suffix of ['.png', '_normal.png']) {
          expect(report.details.filter(d => d.filename === be + old + suffix).map(d => d.status), old).toEqual(['skipped']);
        }
      }
    }
  });
}

it('does not infer a modern UV from a lone legacy pigman or carry over its PBR', async () => {
  const input = {
    [oldPig + '.png']: image(64, 32, 80),
    [oldPig + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'pigzombie', normal: 'spare' } }),
    [be + 'pig/spare.png']: image(64, 32, 120),
  };
  const { out, report } = await run(false, input);
  expect(out[javaPig + '.png']).toBeUndefined();
  expect(out[javaPig + '_n.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === oldPig + '.png')).toMatchObject({ status: 'skipped', warning: true });
});

it('preserves existing routing for CEM, shared geometry and custom entity bindings', async () => {
  const cases: [boolean, string, string, string, object][] = [
    [true, javaPig, oldPig, 'assets/minecraft/optifine/cem/zombified_piglin.jem', {}],
    [false, bedrockPig + '_baby', je + 'piglin/zombie_piglin_baby', 'models/entity/override.geo.json',
      { 'minecraft:geometry': [{ description: { identifier: 'geometry.piglin.baby' } }] }],
    [false, oldPig, javaPig, 'models/entity/override.geo.json',
      { 'geometry.pigzombie.baby:geometry.pigzombie': {} }],
    [false, be + 'villager2/villager', je + 'villager/villager', 'entity/custom.entity.json',
      { 'minecraft:client_entity': { description: { identifier: 'minecraft:villager_v2' } } }],
    [true, javaBlaze, be + 'blaze/blaze', 'assets/minecraft/optifine/cem/blaze.jem', {}],
    [false, bedrockBlaze, je + 'blaze', 'entity/mob.entity.json',
      { 'minecraft:client_entity': { description: { identifier: 'minecraft:blaze' } } }],
  ];
  for (const [toBedrock, source, destination, model, body] of cases) {
    const bytes = image(31, 19, 5, false, 48);
    const { out, report } = await run(toBedrock, { [source + '.png']: bytes, [model]: json(body) });
    samePixels(out, destination + '.png', bytes);
    expect(report.details.find(d => d.filename === source + '.png')?.warning).toBe(true);
  }
});

it('rejects ambiguous alpha, incompatible grids, and mismatched or unpaired PBR with a warning', async () => {
  for (const toBedrock of [true, false]) {
    const src = toBedrock ? javaBlaze : bedrockBlaze;
    const pig = toBedrock ? javaPig : bedrockPig;
    const aux = toBedrock ? '_n.png' : '_normal.png';
    const files = {
      [src + '.png']: image(64, 32, 16, false, 132),
      [src + aux]: image(64, 32, 126),
      [pig + '.png']: image(96, 96, 80),
      [pig + '_baby.png']: image(128, 128, 40),
      [pig + '_baby' + aux]: image(64, 64, 125),
    };
    const { report } = await run(toBedrock, files);
    for (const filename of Object.keys(files)) {
      const status = filename === pig + '_baby.png' ? 'converted' : 'skipped';
      expect(report.details.filter(d => d.filename === filename), filename)
        .toMatchObject([status === 'skipped' ? { status, warning: true } : { status }]);
    }
  }
});

it('does not activate model conversion by default, or expand the two verified Bedrock versions', async () => {
  for (const toBedrock of [true, false]) {
    const src = toBedrock ? javaBlaze : bedrockBlaze;
    const pig = toBedrock ? javaPig : bedrockPig;
    const block = toBedrock ? 'assets/minecraft/textures/block/stone.png' : 'textures/blocks/stone.png';
    const files = { [src + '.png']: image(64, 32, 9), [pig + '.png']: image(64, 64, 42), [block]: image(16, 16, 4) };
    for (const model of [false, null]) {
      const { out } = await run(toBedrock, files, 70, model);
      expect(Object.keys(out).filter(p => p.includes('/entity/'))).toEqual([]);
      expect(Object.keys(out).some(p => p.endsWith('/stone.png'))).toBe(true);
    }
    const legacy = await run(toBedrock, files, 71);
    expect(legacy.out[(toBedrock ? be + 'blaze/blaze' : je + 'blaze') + '.png']).toBeDefined();
    expect(legacy.report.details.find(d => d.filename === src + '.png')).toMatchObject({
      status: 'converted', warning: true, reason: expect.stringMatching(/unverified/i),
    });
  }
});

it('reserves a standard stem for its actual source, including the other extension and material maps', async () => {
  for (const toBedrock of [true, false]) {
    const input: Files = {};
    for (const [j, b, height] of [[javaPig, bedrockPig, 64], [javaBlaze, bedrockBlaze, 32]] as const) {
      const canonical = toBedrock ? j : b;
      const alias = toBedrock ? 'assets/minecraft/' + b : j.slice('assets/minecraft/'.length);
      input[canonical + '.png'] = image(64, height, 41);
      input[alias + '.png'] = image(64, height, 77);
      input[alias + (toBedrock ? '_n.png' : '_normal.png')] = image(64, height, 120);
    }
    for (const files of orders(input)) {
      const { out, report } = await run(toBedrock, files);
      const paths = Object.keys(out).filter(p => p.includes('/entity/') && !p.endsWith('/'));
      expect(paths.sort()).toEqual(
        (toBedrock ? [bedrockPig + '.png', bedrockBlaze + '.tga'] : [javaPig + '.png', javaBlaze + '.png']).sort());
      for (const path of paths) expect(decodeImageToRgbaSync(out[path])?.rgba[0]).toBe(41);
      expect(report.details.filter(d => d.status === 'skipped' && d.warning)).toHaveLength(4);
    }
  }
});

it('skips dedicated legacy aliases even with PBR off without suppressing a shared current normal', async () => {
  const alias = be + 'pig/unused';
  const normal = bedrockPig + '_normal.png';
  const input = {
    [bedrockPig + '.png']: image(64, 64, 15),
    [alias + '.png']: image(64, 64, 36),
    [alias + '.tga']: image(64, 64, 35, true),
    [oldPig + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'unused', normal: bedrockPig + '_normal' } }),
    [normal]: image(64, 64, 128),
  };
  for (const pbr of [false, true]) for (const files of orders(input)) {
    const { out, report } = await run(false, files, 70, true, pbr);
    expect(out[je + 'pig/unused.png']).toBeUndefined();
    expect(Boolean(out[javaPig + '_n.png'])).toBe(pbr);
    for (const file of Object.keys(files)) {
      expect(report.details.filter(d => d.filename === file), file).toHaveLength(1);
    }
  }
});

it('validates a current texture_set color alias without claiming unrelated block colors', async () => {
  const color = image(64, 64, 17);
  const block = image(16, 16, 47);
  const shared = {
    [oldPig + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'textures/blocks/custom' } }),
    'textures/blocks/custom.png': block,
  };
  for (const pbr of [true, false]) {
    const { out } = await run(false, shared, 70, true, pbr);
    samePixels(out, 'assets/minecraft/textures/block/custom.png', block);
    expect(out[javaPig + '.png']).toBeUndefined();
  }
  for (const valid of [true, false]) {
    const input = {
      [bedrockPig + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'diffuse', normal: 'detail' } }),
      [be + 'piglin/diffuse.png']: valid ? color : image(64, 32, 18),
      [be + 'piglin/detail.png']: image(64, 64, 127),
    };
    const disabled = await run(false, input, 70, true, false);
    expect(disabled.out[je + 'piglin/diffuse.png']).toBeUndefined();
    expect(disabled.report.details.find(d => d.filename.endsWith('/diffuse.png'))).toMatchObject({ status: 'skipped', warning: true });
    for (const files of orders(input)) {
      const { out, report } = await run(false, files);
      if (valid) samePixels(out, javaPig + '.png', color);
      else expect(out[javaPig + '.png']).toBeUndefined();
      expect(Boolean(out[javaPig + '_n.png'])).toBe(valid);
      expect(report.details.filter(d => d.filename.endsWith('/diffuse.png')).map(d => d.status))
        .toEqual([valid ? 'converted' : 'skipped']);
    }
  }
});

it('does not reinterpret mixed Blaze alpha or the data channels of its materials', async () => {
  const { rgba } = decodeImageToRgbaSync(image(64, 32, 5, false, 90))!;
  rgba[7] = 255;
  const color = bedrockBlaze + '.tga';
  const { out, report } = await run(false, {
    [color]: encodeRgbaToTgaSync(64, 32, rgba),
    [bedrockBlaze + '_normal.png']: image(64, 32, 127),
  });
  expect(out[javaBlaze + '.png']).toBeUndefined();
  expect(out[javaBlaze + '_n.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === color)).toMatchObject({ status: 'skipped', warning: true });
});

it('selects active subpack colors without borrowing inactive definitions or a legacy normal', async () => {
  const selected = 'subpacks/default/';
  const inactive = 'subpacks/other/';
  const input = {
    [oldPig + '.png']: image(64, 32, 11),
    [oldPig + '_normal.png']: image(64, 64, 124),
    'manifest.json': json({ format_version: 2, header: { min_engine_version: [1,26,70] },
      modules: [{ type: 'resources' }], subpacks: [{ folder_name: 'default', name: 'Default' }] }),
    [inactive + bedrockPig + '.png']: image(64, 64, 16),
    [inactive + bedrockPig + '_normal.png']: image(64, 64, 131),
    [inactive + 'models/entity/custom.geo.json']: json({ 'geometry.piglin': {} }),
    [selected + bedrockPig + '.tga']: image(64, 64, 77, true),
    [selected + 'textures/blocks/stone.png']: image(16, 16, 21),
    [selected + 'textures/blocks/dirt.png']: image(16, 16, 22),
    [selected + 'textures/blocks/sand.png']: image(16, 16, 23),
  };
  for (const files of orders(input)) {
    const { out, report } = await run(false, files);
    samePixels(out, javaPig + '.png', input[selected + bedrockPig + '.tga']);
    expect(out[javaPig + '_n.png']).toBeUndefined();
    expect(report.details.filter(d => d.filename.startsWith(inactive) && d.status === 'converted')).toHaveLength(0);
  }
});
