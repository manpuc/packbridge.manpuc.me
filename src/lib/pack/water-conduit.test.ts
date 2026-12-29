import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import type { ConversionOptions } from './types';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

const java = 'assets/minecraft/textures/';
const be = 'textures/blocks/';
const json = (value: unknown) => strToU8(JSON.stringify(value));
const parse = (bytes?: Uint8Array) => bytes && JSON.parse(strFromU8(bytes));

function image(w: number, h: number, rgb: number[]) {
  const pixels = new Uint8Array(w * h * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set(rgb, i);
  return encodeRgbaToPngSync(w, h, pixels);
}

async function convert(files: Record<string, Uint8Array>, options: Partial<ConversionOptions> = {}, reverse = false) {
  const entries = Object.entries(files);
  const bytes = zipSync(Object.fromEntries(reverse ? entries.reverse() : entries));
  const result = await convertBuffer(bytes.slice().buffer, 'test.zip', {
    direction: 'java-to-bedrock', javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, ...options,
  });
  return { out: unzipSync(result.buffer), report: result.report };
}

const meta = json({ pack: { pack_format: 104, description: 'Synthetic' } });
const body = java + 'entity/conduit/base.png';
const particle = java + 'block/conduit.png';
const shell = image(32, 16, [31, 12, 14, 180]);
const dust = image(16, 16, [201, 12, 14, 255]);

// Distinct coordinates, face IDs, partial alpha and transparent padding with nonzero RGB.
function markedConduit(scale: number, eye = 0) {
  const width = (eye ? 16 : 32) * scale;
  const height = 16 * scale;
  const rgba = new Uint8Array(width * height * 4);
  const faces = eye ? [[0, 0]] : [[6, 0], [12, 0], [0, 6], [6, 6], [12, 6], [18, 6]];
  const side = (eye ? 8 : 6) * scale;
  for (let i = 0; i < rgba.length; i += 4) rgba[i] = 230;
  faces.forEach(([u, v], i) => {
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      rgba.set([i + 1 + eye * 10, x, y, x === y ? 113 : 255], ((v * scale + y) * width + u * scale + x) * 4);
    }
  });
  return { rgba, width, height, png: encodeRgbaToPngSync(width, height, rgba) };
}

it.each([1, 2, 3, 4, 8, 16])('keeps the six conduit face orientations and both eye grids at %ix', async scale => {
  const base = markedConduit(scale);
  const open = markedConduit(scale, 1);
  const closed = markedConduit(scale, 2);
  const cage = image(32, 16, [89, 1, 55, 220]);
  const wind = image(64, 704, [119, 4, 109, 170]);
  const { out } = await convert({
    'pack.mcmeta': meta, [body]: base.png, [particle]: dust,
    [java + 'entity/conduit/open_eye.png']: open.png,
    [java + 'entity/conduit/closed_eye.png']: closed.png,
    [java + 'entity/conduit/cage.png']: cage,
    [java + 'entity/conduit/wind.png']: wind,
    [java + 'entity/conduit/wind_vertical.png']: wind,
  }, { enableModelConversion: scale % 2 === 0 }, scale % 2 === 1);
  const tile = parse(out['textures/terrain_texture.json']).texture_data.conduit.textures;
  expect(tile).toBe(be + 'conduit_base');
  for (const [name, source, w, h] of [[tile, base, 24, 12], [be + 'conduit_open', open, 8, 8], [be + 'conduit_closed', closed, 8, 8]] as const) {
    const actual = decodePngToRgbaSync(out[name + '.png'])!;
    expect([actual.width, actual.height]).toEqual([w * scale, h * scale]);
    for (let y = 0; y < actual.height; y++) {
      const start = y * source.width * 4;
      expect(actual.rgba.subarray(y * actual.width * 4, (y + 1) * actual.width * 4))
        .toEqual(source.rgba.subarray(start, start + actual.width * 4));
    }
  }
  expect(out[be + 'conduit_cage.png']).toEqual(cage);
  expect(out[be + 'conduit_wind_horizontal.png']).toEqual(wind);
  expect(out[be + 'conduit_wind_vertical.png']).toEqual(wind);
});

it.each([false, true])('aligns only matching conduit material maps to the winning color (reverse %s)', async reverse => {
  const { out, report } = await convert({
    'pack.mcmeta': meta, [body]: markedConduit(2).png,
    [java + 'entity/conduit/base_n.png']: image(64, 32, [140, 130, 255, 255]),
    [java + 'entity/conduit/base_s.png']: image(64, 32, [7, 13, 29, 81]),
    [java + 'entity/conduit/open_eye.png']: markedConduit(1, 1).png,
    [java + 'entity/conduit/open_eye_n.png']: image(8, 8, [140, 130, 255, 255]),
    [java + 'entity/conduit/closed_eye_s.png']: dust,
  }, { sourceJavaVersionId: '26.3.0', bedrockVersionId: '1.26.60', enablePbrConversion: true }, reverse);
  const set = parse(out[be + 'conduit_base.texture_set.json'])['minecraft:texture_set'];
  for (const name of [set.color, set.normal, set.metalness_emissive_roughness]) {
    expect(decodePngToRgbaSync(out[be + name + '.png'])).toMatchObject({ width: 48, height: 24 });
  }
  expect(out[be + 'conduit_open.texture_set.json']).toBeUndefined();
  expect(out[be + 'conduit_closed.texture_set.json']).toBeUndefined();
  expect(report.details.filter(d => /_eye_[ns]\.png$/.test(d.filename) && d.status === 'skipped' && d.warning)).toHaveLength(2);
});

it('preserves custom conduit pixels, unknown versions and non-uniform or animated sheets with a warning', async () => {
  const base = markedConduit(1);
  const corner = base.rgba.slice();
  corner[3] = 1;
  for (const [bytes, options, sidecar] of [
    [encodeRgbaToPngSync(32, 16, corner), {}, false],
    [image(64, 16, [1, 2, 3, 0]), {}, false],
    [base.png, { bedrockVersionId: '1.26.71' }, false],
    [base.png, { sourceJavaVersionId: '1.21.5' }, false],
    [base.png, {}, true],
  ] as const) {
    const { out, report } = await convert({
      'pack.mcmeta': meta, [body]: bytes, ...(sidecar && { [body + '.mcmeta']: json({ animation: { height: 8 } }) }),
    }, options);
    expect(out[be + 'conduit_base.png']).toEqual(bytes);
    expect(report.details.find(d => d.filename === body)).toMatchObject({ warning: true, reason: expect.stringMatching(/preserved/) });
  }
});

it.each([false, true])('binds the placed conduit to its body without animating it from block particles (reverse %s)', async reverse => {
  const { out, report } = await convert({
    'pack.mcmeta': meta, [body]: shell, [particle]: dust,
    [particle + '.mcmeta']: json({ animation: { frametime: 8 } }),
    [java + 'entity/conduit/break_particle.png']: dust,
    [java + 'entity/conduit/open_eye.png']: dust,
  }, { enableModelConversion: reverse, enablePbrConversion: reverse }, reverse);
  const tile = parse(out['textures/terrain_texture.json']).texture_data.conduit;
  expect(tile?.textures).toBe(be + 'conduit_base');
  expect(out[tile.textures + '.png']).toEqual(shell);
  expect(out[be + 'conduit_open.png']).toEqual(dust);
  expect(out['textures/flipbook_textures.json']).toBeUndefined();
  expect(report.details.find(d => d.filename === body)).toMatchObject({ warning: true, reason: expect.stringMatching(/UV/) });
  expect(parse(out['textures/textures_list.json'])).toEqual(Object.keys(out).filter(p => /^textures\/.*\.(png|tga)$/.test(p)).sort());
});

it('registers the body by itself and leaves the lower pack in control when only the particle exists', async () => {
  const base = await convert({ 'pack.mcmeta': meta, [body]: shell });
  expect(parse(base.out['textures/terrain_texture.json'])?.texture_data.conduit?.textures).toBe(be + 'conduit_base');
  const single = await convert({ 'pack.mcmeta': meta, [particle]: dust });
  expect(parse(single.out['textures/terrain_texture.json'])?.texture_data.conduit).toBeUndefined();
  expect(single.out[be + 'conduit.png']).toEqual(dust);
  expect(single.report.details.find(d => d.filename === particle)?.warning).toBe(true);
  const broken = await convert({ 'pack.mcmeta': meta, [body]: new Uint8Array(), [particle]: dust });
  expect(parse(broken.out['textures/terrain_texture.json'])?.texture_data.conduit).toBeUndefined();
  expect(broken.out[be + 'conduit_base.png']).toBeUndefined();
  const custom = await convert({ 'pack.mcmeta': meta, [java + 'block/custom/conduit.png']: dust });
  expect(parse(custom.out['textures/terrain_texture.json']).texture_data.conduit.textures).toBe(be + 'custom/conduit');
});

const source = { 'manifest.json': json({ header: { name: 'Water', min_engine_version: [1, 26, 70] } }) };
const toJava = { direction: 'bedrock-to-java' } as const;
const legacy = { ...toJava, javaVersionId: '1.12.2' };
const still = java + 'block/water_still';
const oldStill = java + 'blocks/water_still';
const grey = be + 'water_still_grey';
const blue = be + 'water_still';
const greyImage = image(16, 32, [175, 175, 175, 240]);
const blueImage = image(16, 32, [82, 128, 222, 199]);
const first = (bytes: Uint8Array) => Array.from(decodePngToRgbaSync(bytes)!.rgba.slice(0, 4));
const strip = (flipbook_texture: string, atlas_tile: string, ticks_per_frame: number) =>
  ({ flipbook_texture, atlas_tile, ticks_per_frame, frames: [1, 0] });

it.each(['still_water', 'still_water_grey'])('resolves %s once for color, animation and material in either order', async key => {
  const activeGrey = key === 'still_water_grey';
  const animations = [strip(blue, 'still_water', 7), strip(grey, 'still_water_grey', 3)];
  for (const reverse of [false, true]) {
    for (const swap of [false, true]) {
      const { out, report } = await convert({
        ...source,
        'blocks.json': json({ water: { textures: { up: key, down: key } } }),
        'textures/terrain_texture.json': json({ texture_data: {
          still_water: { textures: blue }, still_water_grey: { textures: grey },
        } }),
        'textures/flipbook_textures.json': json(swap ? [...animations].reverse() : animations),
        [grey + '.png']: greyImage, [blue + '.png']: blueImage,
        [grey + '_normal.png']: image(16, 32, [121, 128, 255, 255]),
        [blue + '_normal.png']: image(16, 32, [132, 128, 255, 255]),
      }, { ...toJava, enablePbrConversion: true }, reverse);
      expect(out[still + '.png']).toEqual(activeGrey ? greyImage : blueImage);
      if (!activeGrey) expect(report.details.find(d => d.filename === blue + '.png')?.warning).toBe(true);
      expect(first(out[still + '_n.png'])[0]).toBe(activeGrey ? 121 : 132);
      for (const suffix of ['.png.mcmeta', '_n.png.mcmeta']) {
        expect(parse(out[still + suffix]).animation).toMatchObject({ frametime: activeGrey ? 3 : 7, frames: [1, 0] });
      }
      expect(report.errorCount).toBe(0);
    }
  }
});

it('approximates only achromatic water for pre-1.13 Java, preserving alpha unless explicitly configured', async () => {
  const files = { ...source, [grey + '.png']: greyImage, [be + 'water_flow_grey.png']: image(32, 64, [125, 125, 125, 42]) };
  const { out, report } = await convert(files, legacy);
  expect(first(out[oldStill + '.png'])).toEqual([16, 93, 145, 240]);
  expect(first(out[java + 'blocks/water_flow.png'])).toEqual([11, 66, 104, 42]);
  expect(report.details.find(d => d.filename === grey + '.png')).toMatchObject({ warning: true, reason: expect.stringMatching(/#1787d4/i) });
  const custom = await convert({ ...files, 'biomes/ocean.client_biome.json': json({
    'minecraft:client_biome': { description: { identifier: 'minecraft:ocean' },
      components: { 'minecraft:water_appearance': { surface_color: '#3399ff', surface_opacity: 0.5 } } },
  }) }, legacy);
  expect(first(custom.out[oldStill + '.png'])).toEqual([35, 105, 175, 120]);
  expect(first(custom.out[java + 'blocks/water_flow.png'])).toEqual([25, 75, 125, 21]);
  const modern = await convert(files, { ...toJava, javaVersionId: '1.13.0' });
  expect(modern.out[still + '.png']).toEqual(greyImage);
  const colored = await convert({ ...source, [grey + '.png']: blueImage }, legacy);
  expect(colored.out[oldStill + '.png']).toEqual(blueImage);
  const unknown = await convert(files, { ...legacy, sourceBedrockVersionId: '1.26.71' });
  expect(unknown.out[oldStill + '.png']).toEqual(greyImage);
  expect(unknown.report.details.find(d => d.filename === grey + '.png')?.warning).toBe(true);
});

it('reads the ocean definition of the selected Bedrock generation when both formats coexist', async () => {
  const files = {
    ...source, [grey + '.png']: greyImage,
    'biomes_client.json': json({ biomes: { ocean: { water_surface_color: '#33ccff' } } }),
    'biomes/ocean.client_biome.json': json({ 'minecraft:client_biome': {
      description: { identifier: 'minecraft:ocean' },
      components: { 'minecraft:water_appearance': { surface_color: '#3366ff', surface_opacity: 0.5 } },
    } }),
  };
  const previous = await convert(files, { ...legacy, sourceBedrockVersionId: '1.21.50' });
  const current = await convert(files, { ...legacy, sourceBedrockVersionId: '1.26.50' });
  expect(first(previous.out[oldStill + '.png'])).toEqual([35, 140, 175, 240]);
  expect(first(current.out[oldStill + '.png'])).toEqual([35, 70, 175, 120]);
});

it('follows the selected block alias through the terrain tile, TGA color and matching texture set', async () => {
  const name = be + 'river';
  const files = {
    ...source,
    'blocks.json': json({ water: { textures: { up: 'lake', down: 'lake' } } }),
    'textures/terrain_texture.json': json({ texture_data: { lake: { textures: name } } }),
    'textures/flipbook_textures.json': json([strip(name, 'lake', 4)]),
    [name + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'water_color', normal: 'river_normal' } }),
    [be + 'water_color.tga']: encodeRgbaToTgaSync(16, 32, decodePngToRgbaSync(blueImage)!.rgba),
    [name + '_normal.png']: image(16, 32, [131, 140, 255, 255]),
    [grey + '.png']: greyImage, [grey + '_mer.png']: greyImage,
  };
  for (const enablePbrConversion of [false, true]) {
    const { out } = await convert(files, { ...toJava, enablePbrConversion });
    expect(first(out[still + '.png'])).toEqual([82, 128, 222, 199]);
    expect(parse(out[still + '.png.mcmeta']).animation.frametime).toBe(4);
    expect(Boolean(out[still + '_n.png'])).toBe(enablePbrConversion);
    expect(out[still + '_s.png']).toBeUndefined();
    expect(Object.keys(out).filter(p => /river|water_color/.test(p))).toEqual([]);
  }
});

it('does not attach orphaned PBR or fall through to a dormant water tile on missing and shared references', async () => {
  for (const name of ['missing', 'stone']) {
    const { out, report } = await convert({
      ...source, [grey + '.png']: greyImage, [be + 'stone.png']: dust, [blue + '_normal.png']: blueImage,
      'textures/terrain_texture.json': json({ texture_data: { still_water_grey: { textures: be + name } } }),
    }, { ...toJava, enablePbrConversion: true });
    expect(out[java + 'block/stone.png']).toEqual(dust);
    expect(Object.keys(out).some(k => k.includes('water_still'))).toBe(false);
    expect(report.details.some(d => d.warning && /water/i.test(d.reason ?? ''))).toBe(true);
  }
});

it('retains the old Java colored strip and reports target tinting at the version boundary only', async () => {
  const files = { 'pack.mcmeta': json({ pack: { pack_format: 3 } }), [oldStill + '.png']: blueImage };
  for (const direction of ['java-to-bedrock', 'java-to-java'] as const) {
    const { out, report } = await convert(files, { direction, sourceJavaVersionId: '1.12.2' });
    expect(out[(direction === 'java-to-bedrock' ? grey : still) + '.png']).toEqual(blueImage);
    expect(report.details.find(d => d.filename === oldStill + '.png')?.warning).toBe(true);
  }
  const same = await convert(files, { direction: 'java-to-java', sourceJavaVersionId: '1.12.2', javaVersionId: '1.12.2' });
  expect(same.out[oldStill + '.png']).toEqual(blueImage);
  expect(same.report.details.some(d => d.warning)).toBe(false);
});

it.each(['1.12.2', '1.13.0'])('takes the %s Java water and only its own companions across the folder rename', async sourceJavaVersionId => {
  const old = sourceJavaVersionId === '1.12.2';
  const files = {
    'pack.mcmeta': json({ pack: { pack_format: old ? 3 : 4 } }),
    [oldStill + '.png']: blueImage, [still + '.png']: greyImage,
    [oldStill + '.png.mcmeta']: json({ animation: { frametime: 7 } }),
    [still + '.png.mcmeta']: json({ animation: { frametime: 4 } }),
    [oldStill + '_n.png']: image(16, 32, [133, 128, 255, 255]),
    [still + '_n.png']: image(16, 32, [121, 128, 255, 255]),
  };
  for (const direction of ['java-to-java', 'java-to-bedrock'] as const) {
    const javaTarget = direction === 'java-to-java';
    const opts = { direction, sourceJavaVersionId, javaVersionId: old ? '1.13.0' : '1.12.2', enablePbrConversion: true };
    for (const reverse of [false, true]) {
      const { out } = await convert(files, opts, reverse);
      const path = javaTarget ? (old ? still : oldStill) : grey;
      expect(out[path + '.png']).toEqual(old ? blueImage : greyImage);
      expect(first(out[path + (javaTarget ? '_n.png' : '_normal.png')])[0]).toBe(old ? 133 : 121);
      const time = javaTarget ? parse(out[path + '.png.mcmeta']).animation.frametime
        : parse(out['textures/flipbook_textures.json'])[0].ticks_per_frame;
      expect(time).toBe(old ? 7 : 4);
    }
    const { out } = await convert({
      'pack.mcmeta': files['pack.mcmeta'], [still + '.png']: greyImage,
      [oldStill + '_n.png']: greyImage, [oldStill + '.png.mcmeta']: files[oldStill + '.png.mcmeta'],
    }, opts);
    expect(Object.keys(out).filter(k => /_n(?:ormal)?\.png|flipbook|\.png\.mcmeta$/.test(k))).toEqual([]);
  }
});

it('keeps dedicated aliases of a dormant water material out of standalone output, including with PBR off', async () => {
  const files = {
    ...source, [grey + '.png']: greyImage,
    [blue + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'other_water' } }),
    [be + 'other_water.png']: blueImage, [be + 'stone.png']: dust,
  };
  for (const enablePbrConversion of [false, true]) {
    const { out } = await convert(files, { ...toJava, enablePbrConversion });
    expect(out[still + '.png']).toEqual(greyImage);
    expect(Object.keys(out).some(k => k.includes('other_water'))).toBe(false);
    expect(out[java + 'block/stone.png']).toEqual(dust);
  }
});

it('does not let two inactive materials sharing a color suppress both active water faces', async () => {
  const flow = be + 'water_flow';
  const dormant = json({ 'minecraft:texture_set': { color: 'shared' } });
  const { out } = await convert({
    ...source, [be + 'stone.png']: dust, [grey + '.png']: greyImage, [flow + '_grey.png']: greyImage,
    [blue + '.texture_set.json']: dormant, [flow + '.texture_set.json']: dormant,
    [be + 'shared.png']: blueImage,
  }, { ...toJava, enablePbrConversion: true });
  expect(out[still + '.png']).toEqual(greyImage);
  expect(out[java + 'block/water_flow.png']).toEqual(greyImage);
});

it('rejects an incomplete frame instead of silently cropping the strip or taking its maps', async () => {
  const { out, report } = await convert({
    ...source, [be + 'stone.png']: dust,
    [grey + '.png']: image(16, 17, [120, 120, 120, 180]), [grey + '_normal.png']: dust,
    'textures/flipbook_textures.json': json([strip(grey, 'still_water_grey', 5)]),
  }, { ...toJava, enablePbrConversion: true });
  expect(Object.keys(out).some(k => k.includes('water_still'))).toBe(false);
  expect(report.details.find(d => d.filename === grey + '.png')).toMatchObject({ status: 'skipped', warning: true });
});

it('uses the animated water strip for the vanilla tile and ignores an obsolete root flipbook', async () => {
  const film = be + 'river';
  const { out } = await convert({
    ...source, [film + '.png']: greyImage,
    'textures/flipbook_textures.json': json([strip(film, 'still_water_grey', 6)]),
    'flipbook_textures.json': json([strip(film, 'still_water_grey', 9)]),
  }, toJava);
  expect(out[still + '.png']).toEqual(greyImage);
  expect(parse(out[still + '.png.mcmeta']).animation.frametime).toBe(6);
  expect(out[java + 'block/river.png']).toBeUndefined();
});

it('does not animate a non-water block from a water reference that points to that block', async () => {
  const { out, report } = await convert({
    ...source, [grey + '.png']: greyImage, [be + 'stone.png']: blueImage,
    'textures/flipbook_textures.json': json([strip(be + 'stone', 'still_water_grey', 7)]),
  }, toJava);
  expect(out[java + 'block/stone.png']).toEqual(blueImage);
  expect(parse(out[java + 'block/stone.png.mcmeta'])?.animation.frametime).not.toBe(7);
  expect(report.details.some(d => d.warning && /water/i.test(d.reason ?? ''))).toBe(true);
});

it('does not choose between conflicting durations for one tile by array order', async () => {
  const entries = [strip(grey, 'still_water_grey', 6), strip(grey, 'still_water_grey', 9)];
  for (const ordered of [entries, [...entries].reverse()]) {
    const { out, report } = await convert({
      ...source, [grey + '.png']: greyImage, 'textures/flipbook_textures.json': json(ordered),
    }, toJava);
    expect(parse(out[still + '.png.mcmeta']).animation.frametime).toBe(2);
    expect(report.details.some(d => d.warning && /ambiguous water animation/i.test(d.reason ?? ''))).toBe(true);
  }
});

const modernJava = { pack: { description: 'Markers', min_format: [104, 0], max_format: [104, 0] } };
const down = { direction: 'java-to-java', sourceJavaVersionId: '26.4.0', javaVersionId: '1.12.2' } as const;

const oldFlow = java + 'blocks/water_flow.png';
const flow = java + 'block/water_flow.png';
const beFlow = be + 'water_flow_grey';
const declared = (patch: number) => json({ header: { name: 'Flow', min_engine_version: [1, 26, patch] } });

it('reads the confirmed 1.26.40 ocean for grey flow without tinting coloured still water or rounding versions', async () => {
  const files = { [grey + '.png']: blueImage, [beFlow + '.png']: greyImage,
    'textures/flipbook_textures.json': json([strip(beFlow, 'flowing_water_grey', 3)]) };
  for (const patch of [4, 39, 40, 41, 71]) {
    const { out, report } = await convert({ ...files, 'manifest.json': declared(patch) }, legacy);
    expect(out[oldStill + '.png']).toEqual(blueImage);
    expect(first(out[oldFlow])).toEqual(patch === 40 ? [16, 93, 145, 240] : [175, 175, 175, 240]);
    expect(parse(out[oldFlow + '.mcmeta']).animation.frametime).toBe(3);
    expect(report.details.find(d => d.filename === beFlow + '.png')).toMatchObject({
      warning: true, reason: expect.stringMatching(patch === 40 ? /#1787d4/i : /unverified/i),
    });
  }
});

it.each(['Java', 'Bedrock'])('keeps coloured texels without disabling tint for the entire %s flow strip', async edition => {
  const je = edition === 'Java';
  const w = 32, h = 1024;
  const pixels = new Uint8Array(w * h * 4);
  const expected = new Uint8Array(pixels.length);
  for (let n = 0; n < w * h; n++) {
    const rgba = n === 0 ? [210, 205, 206, 20] : n === 31 ? [205, 0, 0, 0] :
      n === 32 ? [201, 201, 201, 0] : n >= 31 * w * w ? [23, 108, 218, 200] : [175, 175, 175, 240];
    pixels.set(rgba, n * 4);
    expected.set(rgba[0] !== 175 ? rgba : je ? [43, 81, 156, 240] : [35, 105, 175, 120], n * 4);
  }
  const src = je ? flow : be + 'current.tga';
  const files: Record<string, Uint8Array> = je ? {
    'pack.mcmeta': json(modernJava), [src]: encodeRgbaToPngSync(w, h, pixels),
    [flow + '.mcmeta']: json({ animation: { frames: [31, 0], frametime: 2 } }),
    [still + '.png']: blueImage,
  } : {
    'manifest.json': declared(40), [grey + '.png']: blueImage,
    [beFlow + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'current' } }),
    [src]: encodeRgbaToTgaSync(w, h, pixels),
    'textures/flipbook_textures.json': json([{ ...strip(beFlow, 'flowing_water_grey', 2), frames: [31, 0] }]),
    'biomes/ocean.client_biome.json': json({ 'minecraft:client_biome': {
      description: { identifier: 'minecraft:ocean' },
      components: { 'minecraft:water_appearance': { surface_color: '#3399ff', surface_opacity: 0.5 } },
    } }),
  };
  for (const reverse of [true, false]) {
    const { out, report } = await convert(files, { ...(je ? down : legacy), enablePbrConversion: true }, reverse);
    const img = decodePngToRgbaSync(out[oldFlow])!;
    expect([img.width, img.height]).toEqual([w, h]);
    expect(img.rgba.every((v, i) => v === expected[i])).toBe(true);
    expect(out[oldStill + '.png']).toEqual(blueImage);
    expect(parse(out[oldFlow + '.mcmeta']).animation).toMatchObject({ frametime: 2, frames: [31, 0] });
    expect(report.details.find(d => d.filename === src)).toMatchObject({
      outputPath: oldFlow, warning: true, reason: expect.stringMatching(/neutral.*colored/i),
    });
  }
});

it('allows an identity block atlas but never assumes custom water redirects are identity', async () => {
  const path = 'assets/minecraft/atlases/blocks.json';
  const folder = { type: 'minecraft:directory', source: 'block', prefix: 'block/' };
  const extra = { type: 'minecraft:single', resource: 'minecraft:entity/example' };
  for (const [atlas, identity] of [
    [json({ sources: [folder, extra] }), true],
    [json({ sources: [{ ...folder, type: 'directory' }] }), true],
    [json({ sources: [{ ...folder, source: 'custom' }] }), false],
    [json({ sources: [folder, { ...extra, sprite: 'minecraft:block/water_flow' }] }), false],
    [json({ sources: [{ type: 'filter' }] }), false],
    [strToU8('{'), false],
  ] as const) {
    const { out, report } = await convert({ 'pack.mcmeta': meta, [path]: atlas, [flow]: greyImage }, down);
    expect(first(out[oldFlow])).toEqual(identity ? [43, 81, 156, 240] : [175, 175, 175, 240]);
    expect(report.details.find(d => d.filename === flow)?.warning).toBe(true);
  }
});

it.each(['still', 'flow', 'overlay'])('bakes only the Java ocean colour for grey %s water entering 1.12.2', async role => {
  const src = java + 'block/water_' + role, dst = java + 'blocks/water_' + role;
  const size = role === 'flow' ? 96 : 48, height = role === 'overlay' ? size : 2 * size;
  const pixels = new Uint8Array(size * height * 4);
  const expected = new Uint8Array(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    const v = (i / 4) % 256, a = (i / 4 + 1) % 256;
    pixels.set(a ? [v, v, v, a] : [247, 85, 201, 0], i);
    expected.set(a ? [Math.round(v * 63 / 255), Math.round(v * 118 / 255), Math.round(v * 228 / 255), a]
      : [247, 85, 201, 0], i);
  }
  const bytes = encodeRgbaToPngSync(size, height, pixels);
  const input = {
    'pack.mcmeta': json(modernJava), [src + '.png']: bytes, [dst + '.png']: blueImage,
    [src + '_n.png']: bytes, [src + '_s.png']: bytes,
    ...role !== 'overlay' ? { [src + '.png.mcmeta']: json({ animation: { frametime: 3, frames: [1, 0] } }) } : {},
  };
  for (const reverse of [true, false]) {
    const { out, report } = await convert(input, { ...down, enablePbrConversion: reverse }, reverse);
    const img = decodePngToRgbaSync(out[dst + '.png'])!;
    expect([img.width, img.height]).toEqual([size, height]);
    expect(img.rgba.every((v, i) => v === expected[i])).toBe(true);
    expect(out[dst + '_n.png']).toEqual(bytes);
    expect(out[dst + '_s.png']).toEqual(bytes);
    if (role !== 'overlay') expect(parse(out[dst + '.png.mcmeta']).animation).toEqual({ frametime: 3, frames: [1, 0] });
    const info = report.details.find(d => d.filename === src + '.png');
    expect(info).toMatchObject({ outputPath: dst + '.png', warning: true, status: 'converted' });
    expect(info?.reason).toMatch(/Java ocean #3f76e4/i);
    expect(report.details.find(d => d.filename === dst + '.png')?.status).toBe('skipped');
  }
});

it('respects the pinned Java tint interval and keeps custom water, coloured images and unknown layouts', async () => {
  const old = oldStill + '.png', src = still + '.png';
  for (const [sourceJavaVersionId, pack_format] of [['1.16.0', 5], ['1.16.2', 6]] as const) {
    const { out, report } = await convert({ 'pack.mcmeta': json({ pack: { pack_format } }), [src]: greyImage },
      { ...down, sourceJavaVersionId });
    expect(first(out[old])).toEqual(pack_format === 6 ? [43, 81, 156, 240] : [175, 175, 175, 240]);
    expect(report.details.find(d => d.filename === src)?.warning).toBe(true);
  }
  for (const [bytes, extra] of [
    [blueImage, {}], [image(16, 29, [230, 230, 230, 111]), {}],
    [greyImage, { 'assets/minecraft/optifine/colormap/water.png': blueImage }],
    [greyImage, { 'data/minecraft/worldgen/biome/ocean.json': json({ effects: { water_color: '#ffaabb' } }) }],
  ] as const) {
    const { out, report } = await convert({ 'pack.mcmeta': json(modernJava), [src]: bytes, ...extra }, down);
    expect(out[old]).toEqual(bytes);
    expect(report.details.find(d => d.filename === src)?.warning).toBe(true);
  }
  for (const javaVersionId of ['26.4.0', '1.13.0', '1.11.0']) {
    const { out } = await convert({ 'pack.mcmeta': json(modernJava), [src]: greyImage }, { ...down, javaVersionId });
    expect(out[javaVersionId === '1.11.0' ? old : src]).toEqual(greyImage);
  }
});

const weather = 'textures/environment/weather';
const rain = java + 'environment/rain';
const snow = java + 'environment/snow';
const sharedSheet = image(64, 64, [220, 7, 13, 255]);
const falling = image(64, 256, [181, 186, 248, 47]);

it.each([true, false, undefined])('never binds a shared weather sheet to falling rain, PBR %s', async pbr => {
  const originals = {
    [weather + '.png']: sharedSheet, [weather + '.tga']: encodeRgbaToTgaSync(64, 64, decodePngToRgbaSync(sharedSheet)!.rgba),
    [weather + '_normal.png']: sharedSheet, [weather + '_mers.tga']: encodeRgbaToTgaSync(64, 64, new Uint8Array(64 * 64 * 4)),
    [weather + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'weather', normal: 'weather_normal',
      metalness_emissive_roughness: 'extra_material' } }),
    'textures/environment/extra_material.png': sharedSheet,
  };
  for (const rev of [false, true]) {
    const { out, report } = await convert({ ...source, ...originals, [be + 'snow.png']: dust },
      { ...legacy, enablePbrConversion: pbr, enableModelConversion: pbr }, rev);
    expect(out[java + 'blocks/snow.png']).toEqual(dust);
    expect(Object.keys(out).filter(k => k.startsWith(java + 'environment/') && !k.endsWith('/'))).toEqual([]);
    expect(report).toMatchObject({ convertedCount: 2, skippedCount: Object.keys(originals).length, errorCount: 0 });
    for (const [file, bytes] of Object.entries(originals)) {
      const rows = report.details.filter(d => d.filename === file);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: 'skipped', warning: true, reason: expect.stringMatching(/weather.*rain.*snow/i) });
      expect(out['packbridge-originals/' + file]).toEqual(bytes);
    }
  }
});

it('keeps separate Java rain and snow out of Bedrock precipitation and protects unrelated snow blocks', async () => {
  const files = {
    [rain + '.png']: falling, [snow + '.png']: falling, [rain + '.png.mcmeta']: json({ texture: { blur: true } }),
    [rain + '_n.png']: falling, [snow + '_s.png']: falling,
  };
  for (const enabled of [true, false]) {
    const { out, report } = await convert({ 'pack.mcmeta': meta, ...files, [java + 'block/snow.png']: dust },
      { enablePbrConversion: enabled }, enabled);
    expect(out[be + 'snow.png']).toEqual(dust);
    expect(parse(out['textures/textures_list.json'])).toEqual([be + 'snow.png']);
    expect(report.skippedCount).toBe(Object.keys(files).length);
    for (const [path, bytes] of Object.entries(files)) expect(out['packbridge-originals/' + path]).toEqual(bytes);
  }
  for (const probe of [
    await convert({ 'pack.mcmeta': meta, [snow + '.png']: falling }),
    await convert({ ...source, [weather + '.png']: sharedSheet }, toJava),
  ]) {
    expect(probe.report).toMatchObject({ convertedCount: 0, zeroConversionReason: 'UNSUPPORTED_TARGET' });
    expect(Object.keys(probe.out)).toHaveLength(0);
  }
});

it('does not treat a same-edition weather image as an atlas conversion', async () => {
  const files = { [rain + '.png']: falling, [snow + '.png']: sharedSheet };
  const je = await convert({ 'pack.mcmeta': meta, ...files }, down);
  const bedrock = await convert({ ...source, [weather + '.png']: sharedSheet }, {
    direction: 'bedrock-to-bedrock', sourceBedrockVersionId: '1.26.70', bedrockVersionId: '1.20.80',
  });
  for (const [path, bytes] of Object.entries(files)) expect(je.out[path]).toEqual(bytes);
  expect(bedrock.out[weather + '.png']).toEqual(sharedSheet);
});

it('keeps the active subpack and a shared PBR map through another material without installing weather aliases', async () => {
  const map = 'textures/environment/detail';
  const actual = encodeRgbaToTgaSync(64, 64, new Uint8Array(64 * 64 * 4).fill(187));
  const files = {
    'manifest.json': json({ header: { name: 'Sub', min_engine_version: [1, 26, 70] },
      subpacks: [{ folder_name: 'dense', name: 'Dense', memory_tier: 1 }] }),
    [weather + '.png']: sharedSheet, [weather + '.texture_set.json']: json({
      'minecraft:texture_set': { color: 'weather', normal: 'detail' },
    }),
    ['subpacks/dense/' + weather + '.png']: falling,
    [map + '.tga']: actual,
    [be + 'stone.png']: sharedSheet,
    [be + 'stone.texture_set.json']: json({ 'minecraft:texture_set': { color: 'stone', normal: map } }),
  };
  for (const reverse of [false, true]) {
    const { out, report } = await convert(files, { ...legacy, enablePbrConversion: true }, reverse);
    expect(out[java + 'blocks/stone_n.png']).toBeDefined();
    expect(out[java + 'environment/rain.png']).toBeUndefined();
    const selected = 'subpacks/dense/' + weather + '.png';
    const retained = 'packbridge-originals/' + selected;
    expect(out[retained]).toEqual(falling);
    expect(report.details.find(d => d.filename === selected)).toMatchObject({ status: 'skipped', outputPath: retained });
    expect(out['packbridge-originals/' + weather + '.png']).toBeUndefined();
    expect(report.details.filter(d => d.filename === map + '.tga').some(d => d.status === 'skipped')).toBe(false);
  }
});
