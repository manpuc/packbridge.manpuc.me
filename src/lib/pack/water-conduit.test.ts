import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import type { ConversionOptions } from './types';
import { encodeRgbaToPngSync } from './processors/image';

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
