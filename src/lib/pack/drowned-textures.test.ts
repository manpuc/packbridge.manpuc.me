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

// One distinct opaque marker on every face of all 12 disjoint boxes (6 inner + 6 outer).
function boxFaceCenters([u, v]: Point, w: number, h: number, d: number): Point[] {
  return [
    [u + d + 1, v + 1],               // top
    [u + d + w + 1, v + 1],           // bottom
    [u + 1, v + d + 1],               // right side
    [u + d + 1, v + d + 1],           // front
    [u + d + w + 1, v + d + 1],       // left side
    [u + 2 * d + w + 1, v + d + 1],   // back
  ];
}

const innerBoxes: Array<[Point, number, number, number]> = [
  [[0, 0], 8, 8, 8],     // head
  [[16, 16], 8, 12, 4],  // body
  [[0, 16], 4, 12, 4],   // rightArm
  [[40, 16], 4, 12, 4],  // leftArm
  [[16, 48], 4, 12, 4],  // rightLeg
  [[32, 48], 4, 12, 4],  // leftLeg
];

// [jeOrigin, beOrigin, w, h, d] — rightSleeve and leftPants are swapped.
const outerBoxes: Array<[Point, Point, number, number, number]> = [
  [[0, 0], [32, 0], 8, 8, 8],     // hat
  [[16, 16], [16, 32], 8, 12, 4], // jacket
  [[32, 48], [48, 48], 4, 12, 4], // rightSleeve
  [[40, 16], [40, 32], 4, 12, 4], // leftSleeve
  [[16, 48], [0, 48], 4, 12, 4],  // rightPants
  [[0, 16], [0, 32], 4, 12, 4],   // leftPants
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

it.each([1, 2])('round-trips all 12 adult drowned boxes with swapped rightSleeve/leftPants at %sx', async (scale) => {
  const innerMarkers: Marker[] = [];
  const outerMarkers: Marker[] = [];
  const bedrockMarkers: Marker[] = [];

  let id = 1;
  for (const [origin, w, h, d] of innerBoxes) {
    for (const pt of boxFaceCenters(origin, w, h, d)) {
      const c = colorFor(id++);
      innerMarkers.push([pt, c]);
      bedrockMarkers.push([pt, c]);
    }
  }
  for (const [jeOrigin, beOrigin, w, h, d] of outerBoxes) {
    const jePts = boxFaceCenters(jeOrigin, w, h, d);
    const bePts = boxFaceCenters(beOrigin, w, h, d);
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

it('prefers Bedrock drowned.tga over coexisting drowned.png', async () => {
  const png = atlas(1, [[[9, 9], [10, 20, 30, 255]]], false);
  const tga = atlas(1, [[[9, 9], [200, 210, 220, 255]]], true);
  const out = await convert('bedrock-to-java', {
    [be + 'drowned.png']: png,
    [be + 'drowned.tga']: tga,
  });
  const decoded = decodePngToRgbaSync(out.files[je + 'drowned.png'])!;
  const offset = (9 * 64 + 9) * 4;
  expect(Array.from(decoded.rgba.subarray(offset, offset + 4))).toEqual([200, 210, 220, 255]);
});

it('keeps Beta off by default and does not intercept baby drowned or same-edition packs', async () => {
  const inner = atlas(1, [[[9, 9], [50, 100, 150, 255]]]);
  const stone = encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4));
  const betaOff = await convert('java-to-bedrock', {
    [je + 'drowned.png']: inner,
    'assets/minecraft/textures/block/stone.png': stone,
  }, { enableModelConversion: undefined });
  expect(assertSortedUniqueTexturesList(betaOff.files)).toEqual(['textures/blocks/stone.png']);
  expect(betaOff.report.details.find((d) => d.filename === je + 'drowned.png')).toMatchObject({
    status: 'skipped',
    reason: expect.stringContaining('disabled'),
  });

  // Same-edition Java -> Java keeps drowned.png untouched.
  const sameEdition = await convert('java-to-java', {
    [je + 'drowned.png']: inner,
  }, { enableModelConversion: false });
  expect(sameEdition.files[je + 'drowned.png']).toEqual(inner);
});
