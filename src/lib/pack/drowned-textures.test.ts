import { expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionOptions } from './types';

const je = 'assets/minecraft/textures/entity/zombie/';
const be = 'textures/entity/zombie/';
const json = (o: unknown) => strToU8(JSON.stringify(o));
const javaMeta = { 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Synthetic drowned' } }) };
const bedrockMeta = { 'manifest.json': json({ header: { name: 'Synthetic drowned', min_engine_version: [1, 26, 70] } }) };
const defaults = {
  javaVersionId: '26.4.0',
  bedrockVersionId: '1.26.70',
  enableModelConversion: true,
  enableAudioReencode: false,
  enableGuiConversion: false,
  enablePbrConversion: true,
};

type Point = readonly [number, number];
type Pixel = readonly [number, number, number, number];
type Marker = readonly [Point, Pixel];

type BoxSpec = readonly [jeOrigin: Point, beOrigin: Point, w: number, h: number, d: number, mirror?: boolean];

// Asymmetric marker inside each face (offset from center where possible) so X-mirror flips are detected.
function boxFaceMarkers([u, v]: Point, w: number, h: number, d: number, mirror = false): Point[] {
  const fx = (ox: number, fw: number, lx: number) => ox + (mirror ? fw - 1 - lx : lx);
  // [top, bottom, right, front, left, back]
  const top: Point = [fx(u + d, w, 0), v];
  const bottom: Point = [fx(u + d + w, w, 1), v + 1];
  const front: Point = [fx(u + d, w, 0), v + d + 2];
  const back: Point = [fx(u + 2 * d + w, w, 1), v + d + 3];
  const rightLocal: Point = [fx(u, d, 0), v + d + 4];
  const leftLocal: Point = [fx(u + d + w, d, 1), v + d + 5];
  if (!mirror) return [top, bottom, rightLocal, front, leftLocal, back];
  // Mirrored box swaps right <-> left faces while flipping each horizontally.
  const swappedRight: Point = [fx(u + d + w, d, 0), v + d + 4];
  const swappedLeft: Point = [fx(u, d, 1), v + d + 5];
  return [top, bottom, swappedRight, front, swappedLeft, back];
}

// Bone-by-bone Java DrownedModel <-> Bedrock geometry.zombie.drowned.v1.16.
const innerBoxes: readonly BoxSpec[] = [
  [[0, 0], [0, 0], 8, 8, 8],              // head
  [[16, 16], [16, 16], 8, 12, 4],         // body
  [[40, 16], [0, 16], 4, 12, 4],          // rightArm
  [[32, 48], [40, 16], 4, 12, 4, true],   // leftArm (mirrored on Bedrock)
  [[0, 16], [16, 48], 4, 12, 4],          // rightLeg
  [[16, 48], [32, 48], 4, 12, 4, true],   // leftLeg (mirrored on Bedrock)
];

const outerBoxes: readonly BoxSpec[] = [
  [[0, 0], [32, 0], 8, 8, 8],             // hat
  [[16, 16], [16, 32], 8, 12, 4],         // jacket
  [[40, 16], [48, 48], 4, 12, 4],         // rightSleeve
  [[32, 48], [40, 32], 4, 12, 4, true],   // leftSleeve (mirrored on Bedrock)
  [[0, 16], [0, 48], 4, 12, 4],           // rightPants
  [[16, 48], [0, 32], 4, 12, 4, true],    // leftPants (mirrored on Bedrock)
];

function colorFor(id: number, alpha = 255): Pixel {
  return [(id * 37) % 256, (id * 73 + 29) % 256, (id * 113 + 91) % 256, alpha];
}

function atlas(scale: number, pixels: Marker[], tga = false): Uint8Array {
  const size = 64 * scale;
  const rgba = new Uint8Array(size * size * 4);
  for (const [[x, y], color] of pixels) {
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        rgba.set(color, ((y * scale + dy) * size + (x * scale + dx)) * 4);
      }
    }
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(size, size, rgba);
}

async function convert(
  direction: ConversionOptions['direction'],
  entries: Record<string, Uint8Array>,
  overrides: Partial<ConversionOptions> = {},
) {
  const meta = direction.startsWith('java-') ? javaMeta : bedrockMeta;
  const input = zipSync({ ...meta, ...entries });
  const { buffer, report } = await convertBuffer(input.slice().buffer, 'synthetic-drowned.zip', {
    ...defaults,
    direction,
    ...overrides,
  });
  return { files: unzipSync(buffer), report };
}

function assertSortedUniqueTexturesList(files: Record<string, Uint8Array>) {
  const actual = Object.keys(files).filter((path) => /^textures\/.*\.(png|tga)$/i.test(path)).sort();
  const list = JSON.parse(strFromU8(files['textures/textures_list.json'])) as string[];
  expect(new Set(list).size).toBe(list.length);
  expect(list).toEqual(actual);
  return actual;
}

it.each([1, 2])('round-trips all 12 adult drowned bones with exact assignment and left-limb mirroring at %sx', async (scale) => {
  const innerMarkers: Marker[] = [];
  const outerMarkers: Marker[] = [];
  const bedrockMarkers: Marker[] = [];

  let id = 1;
  for (const [jeOrigin, beOrigin, w, h, d, mirror] of innerBoxes) {
    const jePts = boxFaceMarkers(jeOrigin, w, h, d, false);
    const bePts = boxFaceMarkers(beOrigin, w, h, d, mirror);
    for (let i = 0; i < jePts.length; i++) {
      const c = colorFor(id++);
      innerMarkers.push([jePts[i], c]);
      bedrockMarkers.push([bePts[i], c]);
    }
  }
  for (const [jeOrigin, beOrigin, w, h, d, mirror] of outerBoxes) {
    const jePts = boxFaceMarkers(jeOrigin, w, h, d, false);
    const bePts = boxFaceMarkers(beOrigin, w, h, d, mirror);
    for (let i = 0; i < jePts.length; i++) {
      const c = colorFor(id++);
      outerMarkers.push([jePts[i], c]);
      bedrockMarkers.push([bePts[i], c]);
    }
  }

  const innerJE = atlas(scale, innerMarkers);
  const outerJE = atlas(scale, outerMarkers);
  const expectedBE = atlas(scale, bedrockMarkers, true);

  // Order 1: outer before body (exercises deferred peer handling).
  const toBedrock = await convert('java-to-bedrock', {
    [je + 'drowned_outer_layer.png']: outerJE,
    [je + 'drowned.png']: innerJE,
  });
  expect(assertSortedUniqueTexturesList(toBedrock.files)).toEqual([be + 'drowned.tga']);
  expect(decodeTgaToRgba(toBedrock.files[be + 'drowned.tga'])).toEqual(decodeTgaToRgba(expectedBE));
  expect(toBedrock.report).toMatchObject({ convertedCount: 3, skippedCount: 0, errorCount: 0 });
  expect(toBedrock.report.details).toContainEqual(expect.objectContaining({
    filename: je + 'drowned_outer_layer.png',
    status: 'converted',
    outputPath: be + 'drowned.tga',
    reason: 'Merged with the matching texture',
  }));

  // Order 2: body before outer.
  const toBedrockReversed = await convert('java-to-bedrock', {
    [je + 'drowned.png']: innerJE,
    [je + 'drowned_outer_layer.png']: outerJE,
  });
  expect(assertSortedUniqueTexturesList(toBedrockReversed.files)).toEqual([be + 'drowned.tga']);
  expect(decodeTgaToRgba(toBedrockReversed.files[be + 'drowned.tga'])).toEqual(decodeTgaToRgba(expectedBE));
  expect(toBedrockReversed.report).toMatchObject({ convertedCount: 3, skippedCount: 0, errorCount: 0 });

  // Bedrock -> Java split back into identical inner and outer atlases.
  const toJava = await convert('bedrock-to-java', {
    [be + 'drowned.tga']: expectedBE,
  });
  expect(decodePngToRgbaSync(toJava.files[je + 'drowned.png'])).toEqual(decodePngToRgbaSync(innerJE));
  expect(decodePngToRgbaSync(toJava.files[je + 'drowned_outer_layer.png'])).toEqual(decodePngToRgbaSync(outerJE));
  expect(toJava.report).toMatchObject({ convertedCount: 3, skippedCount: 0, errorCount: 0 });
});

it.each([1, 3, 8])('separates Frostbite sleeves and pants from the inner skin without drowned mirroring at %ix', async scale => {
  const body = je + 'frostbite.png', layer = je + 'frostbite_outer_layer.png';
  const combined = 'textures/entity/frostbite/frostbite.png';
  const inner: Marker[] = [], outer: Marker[] = [], packed: Marker[] = [];
  const offsets: Point[] = [[32, 0], [16, 32], [40, 32], [48, 48], [0, 32], [0, 48]];
  for (const [i, [origin, , w, h, d]] of innerBoxes.entries()) {
    const coat = boxFaceMarkers(offsets[i], w, h, d);
    boxFaceMarkers(origin, w, h, d).forEach((pos, face) => {
      const tag = i * 6 + face;
      inner.push([pos, colorFor(10 + tag)]);
      outer.push([pos, colorFor(80 + tag, face === 4 ? 0 : 255)]);
      packed.push([coat[face], outer.at(-1)![1]]);
    });
  }
  const color = atlas(scale, [...packed, ...inner]);
  const toJava = await convert('bedrock-to-java', { [combined]: color });
  expect(toJava.files[layer]).toEqual(atlas(scale, outer));
  expect(toJava.files[body]).toEqual(atlas(scale, inner));
  expect(toJava.report.details.filter(d => d.filename === combined && d.status === 'converted')).toHaveLength(2);
  const toBedrock = await convert('java-to-bedrock', { [layer]: atlas(scale, outer), [body]: atlas(scale, inner) });
  expect(toBedrock.files[combined]).toEqual(color);
  expect(assertSortedUniqueTexturesList(toBedrock.files)).toEqual([combined]);
  expect(toBedrock.report.details.find(d => d.filename === layer)?.status).toBe('converted');
});

it('keeps an explicitly clear Frostbite layer clear and distinguishes it from a missing peer or baby', async () => {
  const body = je + 'frostbite.png', layer = je + 'frostbite_outer_layer.png';
  const combined = 'textures/entity/frostbite/frostbite.png';
  const visible = atlas(1, [[[44, 21], colorFor(1)]]);
  const clear = atlas(1, []);
  const baby = 'textures/entity/frostbite/frostbite_baby.png';
  const split = await convert('bedrock-to-java', { [combined]: visible, [baby]: visible });
  expect(split.files[layer]).toEqual(clear);
  expect(split.files[je + 'frostbite_baby.png']).toEqual(visible);
  expect(split.files[je + 'frostbite_outer_layer_baby.png']).toBeUndefined();
  const onlyBody = await convert('java-to-bedrock', { [body]: visible });
  expect(onlyBody.files[combined]).toEqual(visible);
  expect(onlyBody.report.details.find(d => d.filename === body)?.warning).toBe(true);
  const both = await convert('java-to-bedrock', { [body]: visible, [layer]: clear });
  expect(both.report.details.some(d => d.warning)).toBe(false);
  for (const files of [{ [layer]: visible }, { [body]: visible, [layer]: atlas(2, []) }]) {
    const bad = await convert('java-to-bedrock', files);
    expect(bad.files[combined]).toBeUndefined();
    expect(bad.report.details.some(d => d.warning)).toBe(true);
  }
});

it('recovers both adult drowned layers from the Bedrock TGA material profile and rejects unrelated masks', async () => {
  const codes: Marker[] = [
    [[8, 8], colorFor(1, 191)], [[9, 8], colorFor(2, 252)], [[10, 8], colorFor(3, 208)],
    [[21, 21], colorFor(4, 205)], [[40, 8], colorFor(5, 252)], [[41, 8], colorFor(6, 255)],
  ];
  const texture = be + 'drowned.tga';
  const { files, report } = await convert('bedrock-to-java', { [texture]: atlas(2, codes, true) });
  expect(files[je + 'drowned.png']).toEqual(atlas(2, codes.slice(0, 4).map(([pt], i) => [pt, colorFor(i + 1)])));
  expect(files[je + 'drowned_outer_layer.png']).toEqual(atlas(2, [[[8, 8], colorFor(5)], [[9, 8], colorFor(6)]]));
  expect(report.details.find(d => d.filename === texture)).toMatchObject({ status: 'converted', warning: true });
  for (const bad of [atlas(2, [...codes, [[21, 22], colorFor(6, 99)]], true),
    atlas(2, [...codes, [[41, 8], colorFor(6, 191)]], true)]) {
    expect((await convert('bedrock-to-java', { [texture]: bad })).files[je + 'drowned.png']).toBeUndefined();
  }
});

it('transfers the distinct baby drowned TGA head and jacket without exporting the emissive value as opacity', async () => {
  const tga = atlas(1, [[[10, 10], colorFor(1, 191)], [[19, 19], colorFor(2)], [[42, 10], colorFor(3)]], true);
  const { files } = await convert('bedrock-to-java', { [be + 'drowned_baby.tga']: tga });
  expect(files[je + 'drowned_baby.png']).toEqual(atlas(1, [[[10, 10], colorFor(1)], [[19, 19], colorFor(2)]]));
  expect(files[je + 'drowned_outer_layer_baby.png']).toEqual(atlas(1, [[[42, 10], colorFor(3)]]));
});

it.each([191, 205, 208, 252, 127])('warns and skips non-binary alpha %s without rounding or mask reuse', async (alpha) => {
  const beNonBinary = atlas(1, [[[9, 9], [120, 180, 160, alpha]]], true);
  const toJava = await convert('bedrock-to-java', { [be + 'drowned.tga']: beNonBinary });
  expect(toJava.files[je + 'drowned.png']).toBeUndefined();
  expect(toJava.files[je + 'drowned_outer_layer.png']).toBeUndefined();
  expect(toJava.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.tga',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/non-binary alpha/),
  }));

  const jeInner = atlas(1, [[[9, 9], [120, 180, 160, alpha]]]);
  const jeOuter = atlas(1, []);
  const toBedrock = await convert('java-to-bedrock', {
    [je + 'drowned.png']: jeInner,
    [je + 'drowned_outer_layer.png']: jeOuter,
  });
  expect(toBedrock.files[be + 'drowned.tga']).toBeUndefined();
  expect(toBedrock.files[be + 'drowned.png']).toBeUndefined();
  expect(toBedrock.report.details).toContainEqual(expect.objectContaining({
    filename: je + 'drowned.png',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/non-binary alpha/),
  }));
});

it('warns and skips missing outer, mismatched scale, invalid PNG, Java TGA, and custom models', async () => {
  const valid = atlas(1, []);
  const valid2x = atlas(2, []);

  for (const [entries, targetFile, reason] of [
    [{ [je + 'drowned.png']: valid }, je + 'drowned.png', /requires the matching/],
    [{ [je + 'drowned_outer_layer.png']: valid }, je + 'drowned_outer_layer.png', /requires the matching/],
    [{ [je + 'drowned.png']: valid, [je + 'drowned_outer_layer.png']: valid2x }, je + 'drowned.png', /share a verified 64×64 scale/],
    [{ [je + 'drowned.png']: new Uint8Array([1, 2, 3]), [je + 'drowned_outer_layer.png']: valid }, je + 'drowned.png', /Invalid/],
    [{ [je + 'drowned.tga']: atlas(1, [], true) }, je + 'drowned.tga', /must be PNG/],
    [{
      [je + 'drowned.png']: valid,
      [je + 'drowned_outer_layer.png']: valid,
      'assets/minecraft/optifine/cem/drowned.jem': json({ models: [] }),
    }, je + 'drowned.png', /Custom drowned model/],
  ] as const) {
    const out = await convert('java-to-bedrock', entries);
    expect(out.files[be + 'drowned.tga']).toBeUndefined();
    expect(out.report.details).toContainEqual(expect.objectContaining({
      filename: targetFile,
      status: 'skipped',
      warning: true,
      reason: expect.stringMatching(reason),
    }));
  }

  const beCustom = await convert('bedrock-to-java', {
    [be + 'drowned.tga']: atlas(1, [], true),
    'models/entity/custom.geo.json': json({
      'minecraft:geometry': [{ description: { identifier: 'geometry.zombie.drowned.v1.16' }, bones: [] }],
    }),
  });
  expect(beCustom.files[je + 'drowned.png']).toBeUndefined();
  expect(beCustom.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.tga',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/Custom drowned model/),
  }));
});

it('warns when artwork falls outside verified adult drowned UVs while preserving mapped faces', async () => {
  const inner = atlas(1, [
    [[9, 9], [10, 200, 150, 255]],
    [[0, 0], [255, 0, 0, 255]], // unused corner outside head face rects
  ]);
  const outer = atlas(1, []);
  const out = await convert('java-to-bedrock', {
    [je + 'drowned.png']: inner,
    [je + 'drowned_outer_layer.png']: outer,
  });
  expect(assertSortedUniqueTexturesList(out.files)).toEqual([be + 'drowned.tga']);
  expect(out.report.details).toContainEqual(expect.objectContaining({
    filename: je + 'drowned.png',
    status: 'converted',
    warning: true,
    reason: expect.stringMatching(/outside the verified adult drowned UVs/),
  }));
});

it('prefers Bedrock drowned.tga over coexisting drowned.png without demotion double-counting', async () => {
  const png = atlas(1, [[[9, 9], [10, 20, 30, 255]]], false);
  const tga = atlas(1, [[[9, 9], [200, 210, 220, 255]]], true);
  const out = await convert('bedrock-to-java', {
    [be + 'drowned.png']: png,
    [be + 'drowned.tga']: tga,
  });
  const decoded = decodePngToRgbaSync(out.files[je + 'drowned.png'])!;
  const offset = (9 * 64 + 9) * 4;
  expect(Array.from(decoded.rgba.subarray(offset, offset + 4))).toEqual([200, 210, 220, 255]);
  expect(out.report).toMatchObject({ convertedCount: 3, skippedCount: 1, errorCount: 0 });
  expect(out.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.png',
    status: 'skipped',
    reason: expect.stringMatching(/Preferred Bedrock drowned\.tga/),
  }));
});

it.each([false, true])('reports a shared drowned PNG once when the model is disabled or uses the TGA (reverse=%s)', async (reverse) => {
  const png = be + 'drowned.png';
  const tga = be + 'drowned.tga';
  const pair = {
    [png]: atlas(1, [[[9, 9], [10, 20, 30, 255]]]),
    [tga]: atlas(1, [[[9, 9], [200, 210, 220, 255]]], true),
  };
  const run = (entries: Record<string, Uint8Array>, enableModelConversion: boolean) =>
    convert('bedrock-to-java', reverse ? Object.fromEntries(Object.entries(entries).reverse()) : entries, { enableModelConversion });

  for (const enabled of [false, true]) {
    const sign = await run({
      ...(enabled ? pair : { [png]: pair[png] }),
      'textures/entity/sign.texture_set.json': json({
        'minecraft:texture_set': { color: 'textures/entity/zombie/drowned' },
      }),
    }, enabled);
    const oak = 'assets/minecraft/textures/entity/signs/oak.png';
    expect(sign.files[oak]).toEqual(pair[png]);
    expect(Boolean(sign.files[je + 'drowned.png'])).toBe(enabled);
    expect(sign.report).toMatchObject({ convertedCount: enabled ? 4 : 2, skippedCount: 0, errorCount: 0 });
    expect(sign.report.details.filter(d => d.filename === png)).toEqual([
      expect.objectContaining({ status: 'converted', outputPath: oak }),
    ]);
  }

  const saddle = await run({
    ...pair,
    'textures/entity/saddle.texture_set.json': json({
      'minecraft:texture_set': { color: 'saddle', normal: 'textures/entity/zombie/drowned' },
    }),
  }, true);
  expect(saddle.report).toMatchObject({ convertedCount: 3, skippedCount: 2, errorCount: 0 });
  expect(saddle.report.details.filter(d => d.filename === png)).toEqual([
    expect.objectContaining({ status: 'skipped', warning: true }),
  ]);
  expect(saddle.report.details.filter(d => d.filename === tga).map(d => d.status)).toEqual(['converted', 'converted']);
});

it('rejects coexisting drowned.png when Bedrock drowned.tga has non-binary alpha regardless of ZIP order', async () => {
  const png = atlas(1, [[[9, 9], [10, 20, 30, 255]]], false);
  const tga = atlas(1, [[[9, 9], [200, 210, 220, 191]]], true);
  for (const entries of [
    { [be + 'drowned.png']: png, [be + 'drowned.tga']: tga },
    { [be + 'drowned.tga']: tga, [be + 'drowned.png']: png },
  ]) {
    const out = await convert('bedrock-to-java', entries);
    expect(out.files[je + 'drowned.png']).toBeUndefined();
    expect(out.files[je + 'drowned_outer_layer.png']).toBeUndefined();
    expect(out.report.details.filter((d) => d.filename === be + 'drowned.png' && d.status === 'converted')).toEqual([]);
    expect(out.report.details).toContainEqual(expect.objectContaining({
      filename: be + 'drowned.tga',
      status: 'skipped',
      warning: true,
      reason: expect.stringMatching(/non-binary alpha/),
    }));
    expect(out.report).toMatchObject({ convertedCount: 0, skippedCount: 3, errorCount: 0 });
  }
});

it('blocks Bedrock PBR texture_set/MERS bypass for adult drowned', async () => {
  const raw = atlas(1, [[[9, 9], [50, 120, 100, 255]]], false);
  const mer = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(128));

  // Case 1: color alias + MERS
  const aliasOut = await convert('bedrock-to-java', {
    [be + 'drowned.texture_set.json']: json({
      format_version: '1.16.100',
      'minecraft:texture_set': { color: 'drowned_alt', metalness_emissive_roughness_subsurface: 'drowned_mers' },
    }),
    [be + 'drowned_alt.png']: raw,
    [be + 'drowned_mers.png']: mer,
  });
  expect(aliasOut.files[je + 'drowned.png']).toBeUndefined();
  expect(aliasOut.files[je + 'drowned_s.png']).toBeUndefined();
  expect(aliasOut.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.texture_set.json',
    status: 'skipped',
    warning: true,
  }));

  // Case 2: uniform color + MER without drowned.tga
  const uniformOut = await convert('bedrock-to-java', {
    [be + 'drowned.texture_set.json']: json({
      format_version: '1.16.100',
      'minecraft:texture_set': { color: [100, 150, 120, 255], metalness_emissive_roughness: 'drowned_mer' },
    }),
    [be + 'drowned_mer.png']: mer,
  });
  expect(uniformOut.files[je + 'drowned.png']).toBeUndefined();
  expect(uniformOut.files[je + 'drowned_s.png']).toBeUndefined();
  expect(uniformOut.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned_mer.png',
    status: 'skipped',
    warning: true,
  }));
});

it.each([false, true])('R4: accounts once for a normal shared by saddle, drowned and optionally a sign (reverse=%s)', async (reverse) => {
  const shared = 'textures/entity/shared.png';
  const normal = encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(128));
  const textureSet = (color: string, normalPath: string) => json({
    format_version: '1.21.30',
    'minecraft:texture_set': { color, normal: normalPath },
  });
  const unsupported = {
    'textures/entity/saddle.texture_set.json': textureSet('saddle', 'shared'),
    [be + 'drowned.texture_set.json']: textureSet('drowned', 'textures/entity/shared'),
    [shared]: normal,
  };
  const run = (entries: Record<string, Uint8Array>) => convert('bedrock-to-java',
    reverse ? Object.fromEntries(Object.entries(entries).reverse()) : entries);
  const skipped = await run(unsupported);
  expect(skipped.report).toMatchObject({
    totalFiles: 4, convertedCount: 0, skippedCount: 4, errorCount: 0, zeroConversionReason: 'UNSUPPORTED_TARGET',
  });
  expect(skipped.report.details.filter(d => d.filename === shared)).toEqual([
    expect.objectContaining({ status: 'skipped', warning: true }),
  ]);

  const sign = {
    'textures/entity/sign.png': encodeRgbaToPngSync(64, 32, new Uint8Array(64 * 32 * 4).fill(255)),
    'textures/entity/sign.texture_set.json': textureSet('sign', 'shared'),
  };
  const control = await run({ ...sign, [shared]: normal });
  const mixed = await run({ ...unsupported, ...sign });
  const oak = 'assets/minecraft/textures/entity/signs/oak';
  expect(mixed.report).toMatchObject({ totalFiles: 6, convertedCount: 3, skippedCount: 2, errorCount: 0 });
  expect(mixed.report.details.filter(d => d.filename === shared)).toEqual([
    expect.objectContaining({ status: 'converted', outputPath: oak + '_n.png' }),
  ]);
  for (const path of [oak + '.png', oak + '_n.png']) {
    expect(control.files[path]).toBeDefined();
    expect(mixed.files[path]).toEqual(control.files[path]);
  }
});

it('scopes CEM and Bedrock model/render_controller overrides to adult drowned', async () => {
  const valid = atlas(1, [[[9, 9], [20, 180, 140, 255]]]);
  const validTga = atlas(1, [[[9, 9], [20, 180, 140, 255]]], true);

  // Java drowned_baby.jem must not suppress adult drowned conversion.
  const jeBaby = await convert('java-to-bedrock', {
    [je + 'drowned.png']: valid,
    [je + 'drowned_outer_layer.png']: atlas(1, []),
    'assets/minecraft/optifine/cem/drowned_baby.jem': json({ models: [] }),
  });
  expect(jeBaby.files[be + 'drowned.tga']).toBeDefined();

  // Bedrock models/entity/drowned.geo.json containing only baby geometry must not suppress adult drowned.
  const beBaby = await convert('bedrock-to-java', {
    [be + 'drowned.tga']: validTga,
    'models/entity/drowned.geo.json': json({
      'minecraft:geometry': [{ description: { identifier: 'geometry.zombie.drowned.baby' }, bones: [] }],
    }),
  });
  expect(beBaby.files[je + 'drowned.png']).toBeDefined();

  // Bedrock render controller referencing adult drowned in an unrelated filename must suppress conversion.
  const beRc = await convert('bedrock-to-java', {
    [be + 'drowned.tga']: validTga,
    'render_controllers/custom_mobs.render_controllers.json': json({
      format_version: '1.8.0',
      render_controllers: { 'controller.render.drowned': {} },
    }),
  });
  expect(beRc.files[je + 'drowned.png']).toBeUndefined();
  expect(beRc.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.tga',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/Custom drowned model/),
  }));
});

it('reports drowned_outer_layer.png as merged when OptiFine sky properties are bundled', async () => {
  const inner = atlas(1, [[[9, 9], [20, 180, 140, 255]]]);
  const outer = atlas(1, []);
  const out = await convert('java-to-bedrock', {
    [je + 'drowned.png']: inner,
    [je + 'drowned_outer_layer.png']: outer,
    'assets/minecraft/optifine/sky/world0/sky1.properties': strToU8('startFadeIn=06:00\n'),
  });
  expect(out.files[be + 'drowned.tga']).toBeDefined();
  expect(out.report.details).toContainEqual(expect.objectContaining({
    filename: je + 'drowned_outer_layer.png',
    status: 'converted',
    outputPath: be + 'drowned.tga',
    reason: 'Merged with the matching texture',
  }));
});

it.each([undefined, false])('warns explicitly when model conversion is %s for adult drowned and leaves same-edition packs alone', async (flag) => {
  const inner = atlas(1, [[[9, 9], [50, 100, 150, 255]]]);
  const stone = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4));
  const betaOff = await convert('java-to-bedrock', {
    [je + 'drowned.png']: inner,
    'assets/minecraft/textures/block/stone.png': stone,
  }, { enableModelConversion: flag });
  expect(assertSortedUniqueTexturesList(betaOff.files)).toEqual(['textures/blocks/stone.png']);
  expect(betaOff.report.details.find((d) => d.filename === je + 'drowned.png')).toMatchObject({
    status: 'skipped',
    warning: true,
    reason: expect.stringContaining('disabled'),
  });

  // Same-edition Java -> Java keeps drowned.png untouched.
  const sameEdition = await convert('java-to-java', {
    [je + 'drowned.png']: inner,
  }, { enableModelConversion: false });
  expect(sameEdition.files[je + 'drowned.png']).toEqual(inner);
});

it('R1: blocks JE->BE LabPBR companion maps for adult drowned without emitting orphan MER/texture_set', async () => {
  const lab = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(128));
  const out = await convert('java-to-bedrock', {
    [je + 'drowned_s.png']: lab,
    [je + 'drowned_n.png']: lab,
    [je + 'drowned_outer_layer_s.png']: lab,
    [je + 'drowned_outer_layer_n.png']: lab,
  });

  const producedPbr = Object.keys(out.files).filter((path) =>
    /drowned.*(?:_mer|_normal|_heightmap|\.texture_set)/i.test(path),
  );
  expect(producedPbr).toEqual([]);
  for (const filename of [
    je + 'drowned_s.png',
    je + 'drowned_n.png',
    je + 'drowned_outer_layer_s.png',
    je + 'drowned_outer_layer_n.png',
  ]) {
    expect(out.report.details).toContainEqual(expect.objectContaining({
      filename,
      status: 'skipped',
      warning: true,
      reason: expect.stringMatching(/Adult drowned PBR\/texture_set conversion is unsupported/),
    }));
  }
});

it('R2a: skips adult drowned conversion when an unrelated CEM file references only drowned_outer_layer.png', async () => {
  const inner = atlas(1, [[[9, 9], [20, 180, 140, 255]]]);
  const outer = atlas(1, []);
  const out = await convert('java-to-bedrock', {
    [je + 'drowned.png']: inner,
    [je + 'drowned_outer_layer.png']: outer,
    'assets/minecraft/optifine/cem/custom_overlay.jem': json({
      texture: 'textures/entity/zombie/drowned_outer_layer.png',
      models: [],
    }),
  });
  expect(out.files[be + 'drowned.tga']).toBeUndefined();
  expect(out.report.details).toContainEqual(expect.objectContaining({
    filename: je + 'drowned.png',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/Custom drowned model/),
  }));
});

it('preserves the shared zombie controller guard for custom, malformed and mixed model packs', async () => {
  const frostbite = 'textures/entity/frostbite/frostbite.png';
  const custom = json({ render_controllers: { 'controller.render.zombie.v2': { textures: ['Texture.custom'] } } });
  for (const controller of [custom, strToU8('{broken')]) {
    const { files, report } = await convert('bedrock-to-java', {
      'render_controllers/zombie.v2.render_controllers.json': controller,
      [be + 'drowned.tga']: atlas(1, [[[9, 9], colorFor(1)]], true),
      [frostbite]: atlas(1, [[[44, 36], colorFor(3)]]),
    });
    expect(files[je + 'drowned.png']).toBeUndefined();
    expect(files[je + 'frostbite_outer_layer.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === be + 'drowned.tga')?.warning).toBe(true);
    expect(report.details.find(d => d.filename === frostbite)?.warning).toBe(true);
  }
});

it('R2b: skips adult drowned conversion when Bedrock defines controller.render.zombie.v2 in an unrelated file', async () => {
  const validTga = atlas(1, [[[9, 9], [20, 180, 140, 255]]], true);
  const out = await convert('bedrock-to-java', {
    [be + 'drowned.tga']: validTga,
    'render_controllers/custom_mobs.render_controllers.json': json({
      format_version: '1.8.0',
      render_controllers: { 'controller.render.zombie.v2': {} },
    }),
  });
  expect(out.files[je + 'drowned.png']).toBeUndefined();
  expect(out.files[je + 'drowned_outer_layer.png']).toBeUndefined();
  expect(out.report.details).toContainEqual(expect.objectContaining({
    filename: be + 'drowned.tga',
    status: 'skipped',
    warning: true,
    reason: expect.stringMatching(/Custom drowned model/),
  }));
});

it('R3: gates both adult drowned PBR guards on vanillaPair so BE 1.26.60 <-> JE 26.3 preserves PBR output', async () => {
  const raw = atlas(1, [[[9, 9], [50, 120, 100, 255]]], false);
  const mer = encodeRgbaToPngSync(64, 64, new Uint8Array(64 * 64 * 4).fill(128));
  const beLegacyInput = zipSync({
    'manifest.json': json({ header: { name: 'Legacy drowned PBR', min_engine_version: [1, 26, 60] } }),
    [be + 'drowned.texture_set.json']: json({
      format_version: '1.16.100',
      'minecraft:texture_set': { color: 'drowned', metalness_emissive_roughness: 'drowned_mer' },
    }),
    [be + 'drowned.png']: raw,
    [be + 'drowned_mer.png']: mer,
  });
  const beToJe = await convertBuffer(beLegacyInput.slice().buffer, 'legacy-drowned-pbr.zip', {
    ...defaults,
    direction: 'bedrock-to-java',
    javaVersionId: '26.3.0',
    bedrockVersionId: '1.26.60',
  });
  const beToJeFiles = unzipSync(beToJe.buffer);
  expect(beToJeFiles[je + 'drowned_s.png']).toBeDefined();

  const jeLegacyInput = zipSync({
    'pack.mcmeta': json({ pack: { pack_format: 97, description: 'Legacy drowned LabPBR' } }),
    [je + 'drowned.png']: raw,
    [je + 'drowned_s.png']: mer,
  });
  const jeToBe = await convertBuffer(jeLegacyInput.slice().buffer, 'legacy-drowned-labpbr.zip', {
    ...defaults,
    direction: 'java-to-bedrock',
    javaVersionId: '26.3.0',
    bedrockVersionId: '1.26.60',
  });
  const jeToBeFiles = unzipSync(jeToBe.buffer);
  expect(jeToBeFiles[be + 'drowned_mer.png']).toBeDefined();
});
