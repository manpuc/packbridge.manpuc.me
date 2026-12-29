import { expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionOptions } from './types';

const je = 'assets/minecraft/textures/entity/fox/';
const be = 'textures/entity/fox/';
const json = (o: unknown) => strToU8(JSON.stringify(o));
const javaMeta = { 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Synthetic fox' } }) };
const bedrockMeta = { 'manifest.json': json({ header: { name: 'Synthetic fox', min_engine_version: [1, 26, 70] } }) };
const defaults = {
  javaVersionId: '26.4.0', bedrockVersionId: '1.26.70', enableModelConversion: true,
  enableAudioReencode: false, enableGuiConversion: false, enablePbrConversion: true,
};
type Pixel = readonly [number, number, number, number];
type Point = readonly [number, number];
type Marker = readonly [Point, Pixel];

// A texel from each of the six faces for each cube, independently indexed
// from the Java model and Bedrock geometry. Distinct colors expose swaps.
const headJE: Point[] = [[7,5],[15,5],[1,11],[7,11],[15,11],[21,11]];
const headBE: Point[] = [[6,0],[14,0],[0,6],[6,6],[14,6],[20,6]];
const shared: Array<[Point[], Point[]]> = [
  [[[9,1],[11,1],[8,2],[9,2],[11,2],[12,2]], [[1,0],[3,0],[0,1],[1,1],[3,1],[4,1]]],
  [[[16,1],[18,1],[15,2],[16,2],[18,2],[19,2]], [[23,0],[25,0],[22,1],[23,1],[25,1],[26,1]]],
  [[[9,18],[13,18],[6,21],[9,21],[13,21],[16,21]], [[3,24],[7,24],[0,27],[3,27],[7,27],[10,27]]],
  [[[30,15],[36,15],[24,21],[30,21],[36,21],[42,21]], [[36,15],[42,15],[30,21],[36,21],[42,21],[48,21]]],
  [[[15,24],[17,24],[13,26],[15,26],[17,26],[19,26]], [[16,24],[18,24],[14,26],[16,26],[18,26],[20,26]]],
  [[[6,24],[8,24],[4,26],[6,26],[8,26],[10,26]], [[24,24],[26,24],[22,26],[24,26],[26,26],[28,26]]],
  [[[35,0],[39,0],[30,5],[35,5],[39,5],[44,5]], [[33,0],[37,0],[28,5],[33,5],[37,5],[42,5]]],
];

function markers(points: Point[], first: number): Marker[] {
  return points.map((point, index) => {
    const id = first + index;
    return [point, [id, 192 - id, (id * 7) % 255, id % 2 ? 127 : 255]];
  });
}

function atlas(width: number, height: number, scale: number, pixels: Marker[], tga = false) {
  const rgba = new Uint8Array(width * height * scale * scale * 4);
  for (const [[x, y], color] of pixels) {
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      rgba.set(color, ((y * scale + dy) * width * scale + x * scale + dx) * 4);
    }
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width * scale, height * scale, rgba);
}

async function convert(direction: ConversionOptions['direction'], entries: Record<string, Uint8Array>, overrides: Partial<ConversionOptions> = {}) {
  const meta = direction.startsWith('java-') ? javaMeta : bedrockMeta;
  const input = zipSync({ ...meta, ...entries });
  const { buffer, report } = await convertBuffer(input.slice().buffer, 'synthetic-fox.zip', { ...defaults, direction, ...overrides });
  return { files: unzipSync(buffer), report };
}

function textures(files: Record<string, Uint8Array>) {
  const actual = Object.keys(files).filter(path => /^textures\/.*\.(png|tga)$/i.test(path)).sort();
  const list = JSON.parse(strFromU8(files['textures/textures_list.json'])) as string[];
  expect([...list].sort()).toEqual(actual);
  return actual;
}

it.each([1, 2])('combines and separates red and snow faces with identical RGBA at %sx', async (scale) => {
  for (const [normal, sleep, target, first] of [
    ['fox', 'fox_sleep', 'fox', 20],
    ['fox_snow', 'fox_snow_sleep', 'arctic_fox', 75],
  ] as const) {
    const commonJE = shared.flatMap(([points], index) => markers(points, first + index * 6));
    const commonBE = shared.flatMap(([, points], index) => markers(points, first + index * 6));
    const normalJE = atlas(48, 32, scale, [...commonJE, ...markers(headJE, first + 42)]);
    const sleepingJE = atlas(48, 32, scale, [...commonJE, ...markers(headJE, first + 48)]);
    const expectedBE = atlas(64, 32, scale, [
      ...commonBE, ...markers(headBE, first + 42), ...markers(headBE.map(([x,y]) => [x, y + 12]), first + 48),
    ]);
    const converted = await convert('java-to-bedrock', { [je + sleep + '.png']: sleepingJE, [je + normal + '.png']: normalJE });
    expect(textures(converted.files)).toEqual([be + target + '.png']);
    expect(decodePngToRgbaSync(converted.files[be + target + '.png'])).toEqual(decodePngToRgbaSync(expectedBE));
    expect(converted.report).toMatchObject({ convertedCount: 3, skippedCount: 0, errorCount: 0 });
    expect(converted.report.details).toContainEqual(expect.objectContaining({
      filename: je + sleep + '.png', status: 'converted', outputPath: be + target + '.png',
    }));

    const reversed = await convert('bedrock-to-java', { [be + target + '.png']: expectedBE });
    expect(reversed.files[je + normal + '.png']).toEqual(normalJE);
    expect(reversed.files[je + sleep + '.png']).toEqual(sleepingJE);
    expect(reversed.report).toMatchObject({ convertedCount: 3, skippedCount: 0, errorCount: 0 });
  }
});

it.each([1, 2])('preserves the four verified baby fox PNG references at %sx', async (scale) => {
  const names = ['fox_baby.png', 'fox_sleep_baby.png', 'fox_snow_baby.png', 'fox_snow_sleep_baby.png'];
  const input = Object.fromEntries(names.map((name, index) => [name, atlas(32, 32, scale, [
    [[5, 5], [20 + index, 119, 31, 151]], [[23, 0], [177, index, 83, 255]],
  ])]));
  const out = await convert('java-to-bedrock', Object.fromEntries(names.map(name => [je + name, input[name]])));
  expect(textures(out.files)).toEqual(names.map(name => be + name).sort());
  const reverse = await convert('bedrock-to-java', Object.fromEntries(names.map(name => [be + name, out.files[be + name]])));
  for (const name of names) expect(reverse.files[je + name]).toEqual(input[name]);
});

it.each([1, 2, 3, 4, 8, 16])('preserves both fox heads and warns on shared coat colors at %sx', async scale => {
  for (const [name, target] of [['fox', 'fox'], ['fox_snow', 'arctic_fox']]) {
    const normal = je + name + '.png';
    const sleep = je + name + '_sleep.png';
    const { files, report } = await convert('java-to-bedrock', {
      [sleep]: atlas(48, 32, scale, [...markers(headJE, 34), [[30,15], [19,20,21,127]]]),
      [normal]: atlas(48, 32, scale, [...markers(headJE, 60), [[30,15], [22,23,24,127]]]),
    });
    const output = be + target + '.png';
    expect(files[output]).toEqual(atlas(64, 32, scale, [
      ...markers(headBE, 60), ...markers(headBE.map(([x,y]) => [x, y + 12]), 34), [[36,15], [22,23,24,127]],
    ]));
    expect(report.details.find(d => d.filename === normal)).toMatchObject({
      status: 'converted', warning: true, reason: expect.stringMatching(/shared.*normal/i),
    });
  }
});

it('warns and skips incomplete, mismatched, invalid and conflicting adult pairs', async () => {
  const normal = je + 'fox.png';
  const sleep = je + 'fox_sleep.png';
  const png = atlas(48, 32, 1, []);
  for (const [entries, reason] of [
    [{ [normal]: png }, /requires one matching/],
    [{ [normal]: png, [sleep]: atlas(48, 32, 2, []) }, /share a verified/],
    [{ [normal]: new Uint8Array([1, 2]), [sleep]: png }, /Invalid/],
    [{ [normal]: png, [sleep]: atlas(48, 32, 1, [[[30,15],[7,90,54,255]]]) }, /disagree/],
  ] as const) {
    const { files, report } = await convert('java-to-bedrock', entries);
    expect(Object.keys(files)).toEqual([]);
    expect(report.convertedCount).toBe(0);
    expect(report.details).toContainEqual(expect.objectContaining({ filename: normal, status: 'skipped', warning: true, reason: expect.stringMatching(reason) }));
  }
});

it('rejects unverified versions, custom geometry and competing Bedrock file formats', async () => {
  const input = { [be + 'fox.png']: atlas(64, 32, 1, []) };
  for (const [files, options, reason] of [
    [input, { javaVersionId: '1.13.0' }, /requires Java/],
    [input, { sourceBedrockVersionId: '1.26.71' }, /requires Java/],
    [{ ...input, 'models/entity/custom.geo.json': json({ 'minecraft:geometry': [{ description: { identifier: 'geometry.fox' }, bones: [] }] }) }, {}, /Custom fox/],
    [{ ...input, [be + 'fox.tga']: atlas(64, 32, 1, [], true) }, {}, /Multiple source files/],
    [{ [be + 'fox.png']: atlas(48, 32, 1, []) }, {}, /64×32/],
  ] as const) {
    const out = await convert('bedrock-to-java', files, options);
    expect(out.files[je + 'fox.png']).toBeUndefined();
    expect(out.report.details).toContainEqual(expect.objectContaining({ filename: be + 'fox.png', status: 'skipped', warning: true, reason: expect.stringMatching(reason) }));
  }
});

it('leaves Beta off by default and preserves unrelated textures and same-edition paths', async () => {
  const fox = atlas(48, 32, 1, []);
  const stone = atlas(16, 16, 1, []);
  const javaEntries = { [je + 'fox.png']: fox, 'assets/minecraft/textures/block/stone.png': stone, 'assets/minecraft/textures/item/stick.png': stone };
  const b = await convert('java-to-bedrock', javaEntries, { enableModelConversion: undefined });
  expect(textures(b.files)).toEqual(['textures/blocks/stone.png', 'textures/items/stick.png']);
  expect(b.report.details.find(row => row.filename === je + 'fox.png')).toMatchObject({ status: 'skipped', reason: expect.stringContaining('disabled') });
  const j = await convert('bedrock-to-java', {
    [be + 'fox.png']: atlas(64, 32, 1, []), 'textures/blocks/stone.png': stone,
    [be + 'fox.texture_set.json']: json({ 'minecraft:texture_set': { color: 'fox' } }),
  }, { enableModelConversion: false });
  expect(j.files[je + 'fox.png']).toBeUndefined();
  expect(j.files['assets/minecraft/textures/block/stone.png']).toBeDefined();
  expect((await convert('java-to-java', javaEntries, { enableModelConversion: false })).files[je + 'fox.png']).toEqual(fox);
});
