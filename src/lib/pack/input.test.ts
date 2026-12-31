import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import * as images from './processors/image';
import { convertBuffer } from './convert-core';
import { encodeRgbaToPngSync } from './processors/image';
import { inspectPack } from './pack-input';
import { inspectZipPreview } from './security';
import type { ConversionDirection, ConversionOptions } from './types';

const json = (value: unknown) => strToU8(JSON.stringify(value));
const tile = (v: number) => encodeRgbaToPngSync(16, 16, new Uint8Array(16 * 16 * 4).fill(v));
const a = tile(17), b = tile(225);
const stone = 'assets/minecraft/textures/block/stone.png';
const dirt = 'textures/blocks/dirt.png';
const java = { 'pack.mcmeta': json({ pack: { pack_format: 4, description: 'test' } }) };
const manifest = (type = 'resources', min_engine_version = [1, 20, 50]) => json({
  format_version: 2, header: { name: 'test', version: [1, 0, 0], min_engine_version },
  modules: [{ type, version: [1, 0, 0] }],
});
const bedrock = { 'manifest.json': manifest() };

it('checks disguised pack icon dimensions before requesting a browser decode', async () => {
  // Header-only fixtures. The browser supplies the decoded test pixels.
  const jpeg = (w: number, h: number) => Uint8Array.of(255,216,255,224,0,4,0,0,
    255,192,0,11,8,h>>8,h,w>>8,w,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,255,217);
  const webp = Uint8Array.of(82,73,70,70,18,0,0,0,87,69,66,80,86,80,56,76,5,0,0,0,47,15,192,3,0,0);
  const decode = vi.spyOn(images, 'decodeImageToRgba').mockResolvedValue({ width:16, height:16, rgba:new Uint8Array(1024).fill(17) });
  try {
    for (const bytes of [jpeg(16,16), webp]) {
      const { out, report } = await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': bytes }, 'bedrock-to-java');
      expect(out['pack.png']).toEqual(a);
      expect(report.details.find(d=>d.filename==='pack_icon.png')).toMatchObject({status:'converted',warning:true});
    }
    expect(decode).toHaveBeenCalledTimes(2);
    for (const bytes of [jpeg(8193,16), jpeg(4097,4096), jpeg(0,32), jpeg(16,16).slice(0,14), webp.slice(0,21), Uint8Array.of(7,8)]) {
      const { out, report } = await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': bytes }, 'bedrock-to-java');
      expect(out['pack.png']).toBeUndefined();
      expect(out['packbridge-originals/pack_icon.png']).toEqual(bytes);
      expect(report.details.find(d=>d.filename==='pack_icon.png')).toMatchObject({status:'skipped',warning:true});
    }
    expect(decode).toHaveBeenCalledTimes(2);
    decode.mockResolvedValue(null);
    const unreadable = await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': jpeg(16,16) }, 'bedrock-to-java');
    expect(unreadable.out['pack.png']).toBeUndefined();
    const only = await convert({ ...bedrock, 'pack_icon.png': jpeg(16,16) }, 'bedrock-to-java');
    expect(only.report.convertedCount).toBe(0);
    expect(decode).toHaveBeenCalledTimes(3);
  } finally {
    decode.mockRestore();
  }
});

it('preserves valid PNG and TGA pack icons and rejects a truncated PNG', async () => {
  const png = async (bytes: Uint8Array) => (await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': bytes }, 'bedrock-to-java')).out['pack.png'];
  expect(await png(a)).toEqual(a);
  expect(await png(images.encodeRgbaToTgaSync(16,16,new Uint8Array(1024).fill(17)))).toEqual(a);
  expect(await png(a.slice(0,33))).toBeUndefined();
  expect(await png(a.slice(0,-12))).toBeUndefined();
  for (const at of [5,29,a.length-1]) {
    const damaged = a.slice();
    damaged[at] ^= 1;
    expect(await png(damaged)).toBeUndefined();
  }
});

it('does not inflate a complete PNG icon or re-encode it', async () => {
  const decode = vi.spyOn(images, 'decodeImageToRgba');
  try {
    const {out} = await convert({ ...bedrock, [dirt]:b, 'pack_icon.png':a }, 'bedrock-to-java');
    expect(out['pack.png']).toEqual(a);
    expect(decode).not.toHaveBeenCalled();
  } finally { decode.mockRestore(); }
});

it('preserves straight alpha when a transparent WebP icon can be read without a canvas', async () => {
  const data = Uint8Array.of(82,73,70,70,18,0,0,0,87,69,66,80,86,80,56,76,5,0,0,0,47,0,0,0,16,0);
  const close = vi.fn();
  vi.stubGlobal('ImageDecoder', class {
    close = close;
    async decode() {
      return { image: {
        format:'BGRA', displayWidth:1, displayHeight:1, close,
        copyTo: (dst:Uint8Array) => { dst.set([77,50,120,125]); },
      } };
    }
  });
  try {
    const {out} = await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': data }, 'bedrock-to-java');
    expect(images.decodePngToRgbaSync(out['pack.png'])?.rgba).toEqual(Uint8Array.of(120,50,77,125));
    expect(close).toHaveBeenCalledTimes(2);
    vi.stubGlobal('ImageDecoder', undefined);
    const kept = await convert({ ...bedrock, [dirt]: b, 'pack_icon.png': data }, 'bedrock-to-java');
    expect(kept.out['packbridge-originals/pack_icon.png']).toEqual(data);
  } finally { vi.unstubAllGlobals(); }
});

it.each(['java-to-java', 'bedrock-to-bedrock', 'java-to-bedrock', 'bedrock-to-java'] as const)(
  'checks pack icon bytes independently of ordinary mapped textures (%s)', async direction => {
    const fromJava = direction.startsWith('java');
    const source = fromJava ? 'pack.png' : 'pack_icon.png';
    const dest = direction.endsWith('java') ? 'pack.png' : 'pack_icon.png';
    const image = fromJava ? stone : 'textures/blocks/stone.png';
    const files = fromJava ? { ...java, [stone.replace('stone', 'dirt')]: b } : { ...bedrock, [dirt]: b };
    const jpeg = Uint8Array.of(255,216,255,192,0,11,8,0,11,0,7,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,255,217);
    const rgba = new Uint8Array(7*11*4).fill(211);
    const decode = vi.spyOn(images,'decodeImageToRgba').mockResolvedValue({width:7,height:11,rgba});
    try {
      const converted = await convert({ ...files, [source]:jpeg, [image]:jpeg }, direction);
      expect(converted.out[dest]).toEqual(encodeRgbaToPngSync(7,11,rgba));
      expect(decode).toHaveBeenCalledTimes(1);
      expect(converted.out['packbridge-originals/'+image]).toEqual(jpeg);
      expect(converted.report.details.find(d=>d.filename===image)).toMatchObject({status:'skipped',warning:true});
      expect(Object.keys(converted.out).filter(k=>!k.startsWith('packbridge-originals/') && k.endsWith('/stone.png'))).toEqual([]);
      decode.mockResolvedValue({width:8,height:9,rgba});
      const wrongSize = await convert({ ...files, [source]:jpeg }, direction);
      expect(wrongSize.out[dest]).toBeUndefined();
      expect(wrongSize.out['packbridge-originals/'+source]).toEqual(jpeg);
    } finally {
      decode.mockRestore();
    }
    const other = source+'.jpg';
    const valid = await convert({ ...files, [source]:a, [other]:jpeg }, direction);
    expect(valid.out[dest]).toEqual(a);
    expect(valid.out['packbridge-originals/'+other]).toEqual(jpeg);
    expect(valid.report.details.find(d=>d.filename===other)).toMatchObject({status:'skipped',warning:true});
  }
);

it('excludes mislabeled web images from material planning and reports one physical original', async () => {
  const normal = 'textures/blocks/detail.png';
  const web = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0);
  const metadata = json({ format_version: '1.16.100', 'minecraft:texture_set': { color: 'stone', normal: 'detail' } });
  const files = { ...bedrock, [normal]: web, 'textures/blocks/stone.png': a, 'textures/blocks/stone.texture_set.json': metadata };
  for (const input of [files, Object.fromEntries(Object.entries(files).reverse())]) {
    const { report, out } = await convert(input, 'bedrock-to-java', { enablePbrConversion: true });
    expect(out[stone]).toEqual(a);
    expect(out[stone.replace('.png', '_n.png')]).toBeUndefined();
    expect(out['packbridge-originals/' + normal]).toEqual(web);
    expect(report.details.filter(d => d.filename === normal)).toEqual([expect.objectContaining({ status: 'skipped', warning: true })]);
  }
});

it('does not activate nonstandard icon filenames', async () => {
  for (const direction of ['bedrock-to-java', 'bedrock-to-bedrock'] as const) {
    const web = Uint8Array.of(255,216,255,224);
    const { out, report } = await convert({ ...bedrock, [dirt]: a, 'pack_icon.jpg': web }, direction);
    expect(out['packbridge-originals/pack_icon.jpg']).toEqual(web);
    expect(report.details.find(x => x.filename === 'pack_icon.jpg')).toMatchObject({ status: 'skipped', warning: true });
    expect(out['pack_icon.png'] ?? out['pack.png']).toBeUndefined();
  }
});

async function convert(files: Record<string, Uint8Array>, direction: ConversionDirection, options: Partial<ConversionOptions> = {}) {
  const { buffer, report } = await convertBuffer(zipSync(files).slice().buffer, 'fixture.mcpack', {
    direction, enableGuiConversion: false, enableAudioReencode: false, ...options,
  });
  return { out: unzipSync(buffer), report };
}

it.each(['java-to-java', 'bedrock-to-bedrock', 'java-to-bedrock', 'bedrock-to-java'] as const)(
  'rejects unrelated archives before copying any files or adding metadata (%s)', async direction => {
    const invalid: Record<string, Uint8Array>[] = [
      {}, { 'notes.txt': json('demo'), 'photos/a.png': a }, { 'voice.ogg': strToU8('OggS') },
      { 'assets/img/cover.png': a }, { 'textures/mobile/cover.png': a },
      { ...java, 'assets/any/images/a.png': a }, java, bedrock,
      { ...java, 'data/minecraft/recipes/soup.json': json({}) },
      { 'manifest.json': manifest('data'), [dirt]: a },
    ];
    for (const files of invalid) await expect(convert(files, direction)).rejects.toThrow('INVALID_PACK');
  }
);

it.each([
  ['pack.mcmeta', 'java_metadata', stone, 'java-to-bedrock'],
  ['manifest.json', 'bedrock_metadata', dirt, 'bedrock-to-java'],
] as const)('records %s parse errors on rejection without rejecting valid partial packs', async (key, readFailure, path, direction) => {
  const malformed = { [key]: strToU8('{"secret":"USER_SUPPLIED_TEXT"') };
  await expect(convert(malformed, direction)).rejects.toMatchObject({ message: 'INVALID_PACK', readFailure });
  const { report } = await convert({ ...malformed, [path]: a }, direction);
  expect(report.convertedCount).toBeGreaterThan(0);
});

it('distinguishes a missing Bedrock resource module from missing files at both entry points', async () => {
  const dataOnly = { 'manifest.json': manifest('data'), [dirt]: a };
  const failure = { message: 'INVALID_PACK', readFailure: 'bedrock_modules' };
  expect(() => inspect(dataOnly)).toThrow(expect.objectContaining(failure));
  await expect(convert(dataOnly, 'bedrock-to-java')).rejects.toMatchObject(failure);
  expect(inspect({ ...bedrock, [dirt]: a })).toBeDefined();
});

it('checks the actual payload, including definitions, before reporting success', async () => {
  await expect(convert({ [stone]: json('not an image') }, 'java-to-java')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'assets/minecraft/lang/en_us.json': json({}) }, 'java-to-java')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'textures/item_texture.json': json({ not: 'a table' }) }, 'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK');
  const lang = { 'assets/mod/lang/en_us.json': json({ 'mod.x': 'X' }) };
  expect((await convert(lang, 'java-to-java')).out).toMatchObject(lang);
  const custom = { 'assets/mod/textures/item/custom.png': a, 'credits.txt': strToU8('Credits') };
  expect((await convert(custom, 'java-to-java')).out).toMatchObject(custom);
});

it('uses compatible explicit Java sources in both directions, never a stale incompatible source', async () => {
  const path = 'assets/minecraft/textures/item/';
  const files = { ...java, [path + 'red_dye.png']: b, [path + 'rose_red.png']: a };
  for (const src of ['1.13.0', '1.14.0', '26.4.0']) {
    const winner = src === '1.13.0' ? a : b;
    const cross = await convert(files, 'java-to-bedrock', { sourceJavaVersionId: src });
    expect(cross.out['textures/items/dye_powder_red.png']).toEqual(winner);
    const same = await convert(files, 'java-to-java', { sourceJavaVersionId: src, javaVersionId: '1.12.2' });
    expect(same.out['assets/minecraft/textures/items/dye_powder_red.png']).toEqual(winner);
    if (src === '26.4.0') expect(cross.report.inputWarnings).toContain('warnSourceIgnored');
  }
});

it('uses the same default source for the image, model and event when format 4 is shared', async () => {
  const item = 'assets/minecraft/models/item/';
  const files = {
    ...java,
    [item + 'oak_sign.json']: json({ parent: 'item/generated', textures: { layer0: 'item/oak_sign' } }),
    'assets/minecraft/textures/item/oak_sign.png': a,
    'assets/minecraft/sounds/random/click_stereo.ogg': strToU8('OggS-synthetic-click'),
  };
  const detected = inspect(files).javaDefault?.id;
  expect(detected).toBe('1.14.0');
  for (const sourceJavaVersionId of [undefined, detected, '26.4.0']) {
    const same = await convert(files, 'java-to-java', { javaVersionId: '1.12.2', sourceJavaVersionId });
    expect(same.out[item + 'sign.json']).toBeDefined();
    expect(JSON.parse(strFromU8(same.out[item + 'sign.json'])).textures.layer0).toBe('items/sign');
    expect(same.out['assets/minecraft/textures/items/sign.png']).toEqual(a);
    const cross = await convert(files, 'java-to-bedrock', { bedrockVersionId: '1.26.70', sourceJavaVersionId });
    expect(cross.out['sounds/sound_definitions.json']).toBeDefined();
    const events = JSON.parse(strFromU8(cross.out['sounds/sound_definitions.json'])).sound_definitions;
    expect(events['random.click'].sounds).toEqual(['sounds/random/click_stereo']);
  }
});

it('does not combine Java and Bedrock siblings or choose a pack by extension or ZIP order', async () => {
  const entries = { ...java, [stone]: a, ...bedrock, [dirt]: b };
  for (const files of [entries, Object.fromEntries(Object.entries(entries).reverse())]) {
    for (const edition of ['java', 'bedrock'] as const) {
      const { out, report } = await convert(files, edition === 'java' ? 'java-to-java' : 'bedrock-to-bedrock');
      expect(out[edition === 'java' ? stone : dirt]).toEqual(edition === 'java' ? a : b);
      expect(out[edition === 'java' ? dirt : stone]).toBeUndefined();
      expect(out[edition === 'java' ? 'manifest.json' : 'pack.mcmeta']).toBeUndefined();
      expect(report.inputWarnings).toContain('warnMixedPack');
    }
  }
});

it('rejects a pack containing only opposite-edition resources instead of reversing the declaration', async () => {
  await expect(convert({ ...bedrock, [stone]: a }, 'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK_BEDROCK');
  await expect(convert({ ...java, [dirt]: b }, 'bedrock-to-java')).rejects.toThrow('INVALID_PACK_JAVA');
});

it('does not count unrelated files when no eligible resource survived the conversion', async () => {
  const { report, out } = await convert({
    ...java, 'credits.txt': strToU8('demo'), 'assets/minecraft/textures/gui/icons.png': a,
  }, 'java-to-bedrock');
  expect(report.convertedCount).toBe(0);
  expect(out['manifest.json']).toBeUndefined();
});

it('resolves a nested resource pack and recovers a broken declaration without copying it as valid', async () => {
  const { report, out } = await convert({
    'wrapper/actual/pack.mcmeta': strToU8('{'), ['wrapper/actual/' + stone]: a,
    'manifest.json': json({ name: 'web application' }),
  }, 'java-to-java', { javaVersionId: '1.21.4' });
  expect(out[stone]).toEqual(a);
  expect(JSON.parse(strFromU8(out['pack.mcmeta'])).pack.pack_format).toBe(46);
  expect(report.inputWarnings).toContain('warnInvalidMetadata');
});

function inspect(files: Record<string, Uint8Array>) {
  return inspectPack(inspectZipPreview(zipSync(files).slice().buffer));
}

it('uses one normalized root for preview and conversion, including wrappers named like a resource folder', async () => {
  for (const [root, path, direction] of [
    ['assets/', stone, 'java-to-java'], ['textures/', dirt, 'bedrock-to-bedrock'],
    ['wrapper/one/', stone, 'java-to-java'],
  ] as const) {
    const files = { [root + path]: a };
    expect(inspect(files).root).toBe(root);
    expect((await convert(files, direction)).out[path]).toEqual(a);
  }
  const siblings = {
    'first/pack.mcmeta': java['pack.mcmeta'], ['first/' + stone]: a,
    'second/pack/pack.mcmeta': java['pack.mcmeta'], ['second/pack/' + stone]: b,
  };
  expect(() => inspect(siblings)).toThrow('INVALID_PACK_MULTIPLE');
  await expect(convert(siblings, 'java-to-java')).rejects.toThrow('INVALID_PACK_MULTIPLE');
  const nested = { ...java, [stone]: a, 'other/pack.mcmeta': java['pack.mcmeta'], ['other/' + stone]: b };
  expect(() => inspect(nested)).toThrow('INVALID_PACK_MULTIPLE');
  await expect(convert(nested, 'java-to-java')).rejects.toThrow('INVALID_PACK_MULTIPLE');
});

it('does not accept arbitrary files based on a plausible suffix, folder or JSON name', async () => {
  for (const path of [
    'assets/minecraft/textures/cover.png', 'assets/photos/textures/image.png',
    'assets/minecraft/textures/item/test.jpg', 'assets/minecraft/blockstates/demo.json',
    'models/example.geo.json', 'blocks.json', 'ui/template.json', 'sounds/mob/not-a-sound.wav',
  ]) {
    await expect(convert({ [path]: path.endsWith('.png') ? a : json({ unrelated: 'a photo' }) },
      path.startsWith('assets/') ? 'java-to-java' : 'bedrock-to-bedrock'), path).rejects.toThrow('INVALID_PACK');
  }
  const custom = { ...java, 'assets/example/textures/my_pack/image.png': a };
  expect((await convert(custom, 'java-to-java', { sourceJavaVersionId: '1.14.0', javaVersionId: '1.14.0' })).out).toMatchObject(custom);
});

it('requires resource content before trusting names from an unrelated archive', async () => {
  const page = json({ title: 'Page' });
  const files = { 'manifest.json': page, 'ui/strings.json': page, 'assets/img/icon.png': a, 'textures/banner.png': b };
  for (const direction of ['bedrock-to-java', 'bedrock-to-bedrock'] as const) {
    await expect(convert(files, direction)).rejects.toThrow('INVALID_PACK');
  }
  const atlas = (textures: unknown) => ({ 'textures/terrain_texture.json': json({ texture_data: { x: { textures } } }) });
  await expect(convert(atlas({}), 'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'animations/boxes.json': page }, 'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'manifest.json': json({ header: { title: 'Application' } }),
    'pack_icon.png': a, 'textures/banner.png': a }, 'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'ui/app.json': json({ variables: [] }), 'textures/photos/cover.png': a },
    'bedrock-to-bedrock')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ 'assets/photo/models/page.json': json({ textures: {} }) },
    'java-to-java')).rejects.toThrow('INVALID_PACK');
  await expect(convert({ ...java, 'assets/example/textures/picture.jpg': new Uint8Array([255, 216, 255]) },
    'java-to-java')).rejects.toThrow('INVALID_PACK');
  const overrides = atlas([{ path: 'textures/blocks/stone' }]);
  expect((await convert(overrides, 'bedrock-to-bedrock')).out).toMatchObject(overrides);
});

it('isolates the selected edition’s icon and overlay in a mixed resource pack', async () => {
  const files = {
    ...bedrock, [dirt]: a, 'pack_icon.png': b, 'pack.png': a,
    'pack.mcmeta': json({ pack: { pack_format: 18, supported_formats: [18, 22] },
      overlays: { entries: [{ directory: 'next', formats: 22 }] } }),
    [stone]: a, ['next/' + stone]: b,
  };
  const javaOut = (await convert(files, 'java-to-java', { javaVersionId: '1.20.3' })).out;
  expect(javaOut['pack.png']).toEqual(a);
  expect(javaOut['pack_icon.png']).toBeUndefined();
  expect(javaOut['next/' + stone]).toEqual(b);
  const beOut = (await convert(files, 'bedrock-to-bedrock')).out;
  expect(beOut['pack_icon.png']).toEqual(b);
  expect(beOut['pack.png']).toBeUndefined();
  expect(beOut['next/' + stone]).toBeUndefined();
});

it('distinguishes a minimum engine version from a user-selected release', async () => {
  const files = { ...bedrock, [dirt]: b, 'textures/items/wooden_spear.png': a };
  const input = inspect(files);
  expect(input.warnings).toEqual([]);
  expect(input.bedrockChoices.map(v => v.id)).toContain('1.26.70');
  expect(input.bedrockChoices.map(v => v.id)).not.toContain('1.20.0');
  const { out, report } = await convert(files, 'bedrock-to-bedrock', {
    sourceBedrockVersionId: '1.26.70', bedrockVersionId: '1.26.70',
  });
  expect(out['manifest.json']).toEqual(files['manifest.json']);
  expect(report.inputWarnings).toBeUndefined();
  const old = await convert(files, 'bedrock-to-java', { sourceBedrockVersionId: '1.20.0' });
  expect(old.report.inputWarnings).toContain('warnSourceIgnored');
  const semver = { 'manifest.json': json({
    format_version: 3, header: { min_engine_version: '1.20.50' }, modules: [{ type: 'resources' }],
  }), [dirt]: b };
  expect(inspect(semver).engine).toEqual([1, 20, 50]);
  const updated = await convert(semver, 'bedrock-to-bedrock', { bedrockVersionId: '1.26.70' });
  expect(JSON.parse(strFromU8(updated.out['manifest.json'])).header.min_engine_version).toBe('1.26.70');
});

it.each([
  ['1.16.200', '1.26.70', 'cow/cow'],
  ['1.20.40', '1.20.50', 'bat'],
])('warns on changed layouts with an unlisted minimum %s', async (min, target, role) => {
  const path = 'textures/entity/' + role + '.png';
  const { out, report } = await convert({
    'manifest.json': manifest('resources', min.split('.').map(Number)), [path]: a,
  }, 'bedrock-to-bedrock', { bedrockVersionId: target });
  expect(out[path]).toEqual(a);
  expect(report.details.find(d => d.filename === path)).toMatchObject({ warning: true, reason: expect.stringMatching(/layout/) });
});

it.each(['bedrock-to-bedrock', 'bedrock-to-java'] as const)('marks unverified GUI bindings only for the effective source (%s)', async direction => {
  const files = { 'manifest.json': manifest('resources', [1, 16, 200]), 'textures/ui/heart.png': encodeRgbaToPngSync(9, 9, new Uint8Array(9 * 9 * 4).fill(42)), [dirt]: a };
  const options = { enableGuiConversion: true, bedrockVersionId: '1.26.70', javaVersionId: '26.4.0' };
  const auto = await convert(files, direction, options);
  expect(auto.report.details.some(d => d.warning && d.reason?.includes('GUI image only'))).toBe(true);
  expect(auto.report.inputWarnings).toEqual(['warnUnlistedBedrock']);
  const explicit = await convert(files, direction, { ...options, sourceBedrockVersionId: '1.20.80' });
  expect(explicit.report.details.some(d => d.reason?.includes('GUI image only'))).toBe(false);
  expect(explicit.report.inputWarnings).toBeUndefined();
});

it.each([
  [30, 'stone', '1.21.50', 'flattened_stone'],
  [40, 'flattened_stone', '1.21.0', 'stone'],
  [40, 'stone', '1.21.50', 'flattened_stone'],
] as const)('resolves a vanilla flipbook at 1.21.%i (%s → %s)', async (patch, atlas_tile, target, expected) => {
  const book = 'textures/flipbook_textures.json';
  const { out } = await convert({
    'manifest.json': manifest('resources', [1, 21, patch]), 'textures/blocks/stone.png': a,
    'textures/terrain_texture.json': json({ texture_data: { still_water: { textures: 'textures/blocks/water_still' } } }),
    [book]: json([{ atlas_tile, flipbook_texture: 'textures/blocks/stone', ticks_per_frame: 3 }]),
  }, 'bedrock-to-bedrock', { bedrockVersionId: target });
  expect(JSON.parse(strFromU8(out[book]))[0]).toMatchObject({ atlas_tile: expected, ticks_per_frame: 3 });
});

it('keeps both explicit animations when a tentative atlas move would collapse two keys', async () => {
  const book = 'textures/flipbook_textures.json';
  const rows = ['stone', 'flattened_stone'].map((atlas_tile, i) =>
    ({ atlas_tile, flipbook_texture: 'textures/blocks/stone', ticks_per_frame: i + 2 }));
  for (const target of ['1.21.0', '1.21.50']) {
    const original = json(target === '1.21.0' ? rows : [...rows].reverse());
    const { out, report } = await convert({
      'manifest.json': manifest('resources', [1, 21, 40]), 'textures/blocks/stone.png': a, [book]: original,
    }, 'bedrock-to-bedrock', { bedrockVersionId: target });
    expect(out[book]).toEqual(original);
    expect(report.details.find(d => d.filename === book)?.warning).toBe(true);
  }
});

it.each([
  ['1.16.200', '1.16.0', 'metalness_emissive_roughness'],
  ['1.21.40', '1.21.0', 'metalness_emissive_roughness_subsurface'],
])('checks material support when %s and %s share a model schema', async (source, target, key) => {
  const path = 'textures/entity/zombie/zombie.texture_set.json';
  const set = json({ 'minecraft:texture_set': { color: 'zombie', [key]: 'zombie_mer' } });
  const { out, report } = await convert({
    'manifest.json': manifest('resources', source.split('.').map(Number)),
    [path]: set, 'textures/entity/zombie/zombie.png': a,
  }, 'bedrock-to-bedrock', { bedrockVersionId: target, enablePbrConversion: true });
  expect(out[path]).toEqual(set);
  expect(report.details.find(d => d.filename === path)?.reason).toMatch(/texture set format/);
});

it('preserves supported ranges for unchanged sources and honors both overlay and decimal bounds', async () => {
  const metadata = (pack: object) => ({ 'pack.mcmeta': json({ pack }), [stone]: a });
  const shared = metadata({ pack_format: 18, supported_formats: { min_inclusive: 18, max_inclusive: 22 } });
  expect(inspect(shared).javaChoices.map(v => v.id)).toEqual(['1.20.3', '1.20.2']);
  expect((await convert(shared, 'java-to-java', { javaVersionId: '1.20.2', sourceJavaVersionId: '1.20.2' })).out)
    .toMatchObject(shared);
  expect(inspect(metadata({ min_format: 97, max_format: [97] })).javaDefault?.id).toBe('26.3.0');
  expect(inspect(metadata({ min_format: [97, 1], max_format: [104, 0] })).javaChoices.map(v => v.id))
    .toEqual(['26.4.0', '26.3.0']);
  await expect(convert(metadata({ min_format: 97, max_format: [97, 0] }), 'java-to-bedrock'))
    .rejects.toThrow('UNSUPPORTED_PACK_VERSION');
  for (const pack of [
    { pack_format: '4' }, { pack_format: 18, supported_formats: [22, 34] },
    { min_format: [97, 1], max_format: [97, 0] }, { min_format: 104 },
    { pack_format: 18, supported_formats: null }, { pack_format: 104, supported_formats: [18, 104], min_format: 104, max_format: 104 },
  ]) expect(inspect(metadata(pack)).warnings).toContain('warnInvalidMetadata');

  const layer = {
    'pack.mcmeta': json({ pack: { pack_format: 18, supported_formats: [18, 22] },
      overlays: { entries: [{ directory: 'newer', formats: 22 }] } }),
    ['newer/' + stone]: b,
  };
  const inactive = await convert(layer, 'java-to-java', { javaVersionId: '1.20.2', sourceJavaVersionId: '1.20.2' });
  expect(inactive.report.convertedCount).toBe(0);
  expect(inactive.out['pack.mcmeta']).toBeUndefined();
  expect((await convert(layer, 'java-to-bedrock', { sourceJavaVersionId: '1.20.3' })).out['textures/blocks/stone.png']).toEqual(b);
});

it('only warns about strong edition or folder conflicts, without using asset age to override declarations', async () => {
  const old = 'assets/minecraft/textures/blocks/stone.png';
  const oldMeta = { 'pack.mcmeta': json({ pack: { pack_format: 3 } }) };
  expect(inspect({ ...java, [old]: a }).warnings).toEqual(['warnOldFolders']);
  expect(inspect({ ...oldMeta, [stone]: a }).warnings).toEqual(['warnNewFolders']);
  expect(inspect({ ...java, [stone]: a, [old]: b }).warnings).toEqual([]);
  expect(inspect({ ...java, 'assets/mod/textures/items/legacy.png': a }).warnings).toEqual([]);
  expect(inspect({ ...java, [stone]: a, 'textures/gallery/cover.png': b }).warnings).toEqual([]);
  const mixed = { ...bedrock, [stone]: b, [dirt]: a };
  expect(inspect(mixed).editions).toEqual(['bedrock']);
  const result = await convert(mixed, 'bedrock-to-bedrock');
  expect(result.report.inputWarnings).toEqual(['warnBedrockStructure']);
  expect(result.out[stone]).toBeUndefined();
  expect(result.out[dirt]).toEqual(a);
  const malformed = { ...java, [stone]: a, 'manifest.json': json({ name: 'site' }) };
  expect((await convert(malformed, 'java-to-java')).out['manifest.json']).toBeUndefined();
});

it('keeps the root declaration when a Java overlay has ignored metadata, and respects the selected source', async () => {
  const files = {
    'pack.mcmeta': json({ pack: { pack_format: 18, supported_formats: [18, 22] },
      overlays: { entries: [{ directory: 'newer', formats: 22 }] } }),
    'newer/pack.mcmeta': java['pack.mcmeta'], 'newer/pack.png': a, ['newer/' + stone]: b,
  };
  expect(inspect(files).javaChoices.map(v => v.id)).toEqual(['1.20.3', '1.20.2']);
  expect((await convert(files, 'java-to-bedrock', { sourceJavaVersionId: '1.20.2' })).report.convertedCount).toBe(0);
  const active = await convert(files, 'java-to-bedrock', { sourceJavaVersionId: '1.20.3' });
  expect(active.out['textures/blocks/stone.png']).toEqual(b);
  expect(active.out['pack_icon.png']).toBeUndefined();
  expect(inspectZipPreview(zipSync(files).slice().buffer).iconBytes).toBeNull();
  const older = await convert(files, 'java-to-java', { javaVersionId: '1.12.2' });
  expect(older.out['newer/pack.mcmeta']).toBeUndefined();
  expect(older.out['newer/pack.png']).toBeUndefined();
  expect(older.out['assets/minecraft/textures/blocks/stone.png']).toEqual(b);
});

it('uses the modern version window and validates the legacy overlay fields for the whole list', async () => {
  const pack = { min_format: 97, max_format: 104, pack_format: 4 };
  const current = { directory: 'current', min_format: 97, max_format: 104 };
  const old = { directory: 'legacy', min_format: 46, max_format: 55, formats: [46, 55] };
  const inspectEntries = (...entries: object[]) => inspect({
    'pack.mcmeta': json({ pack, overlays: { entries } }), [stone]: a,
  });
  expect(inspectEntries(current).javaChoices.map(v => v.id)).toEqual(['26.4.0', '26.3.0']);
  expect(inspectEntries(current).warnings).toEqual([]);
  expect(inspectEntries(old, current).warnings).toContain('warnInvalidMetadata');
  expect(inspectEntries({ ...current, formats: [97, 104] }).warnings).toContain('warnInvalidMetadata');
  expect(inspectEntries(old, { ...current, formats: [97, 104] }).warnings).toEqual([]);
});

it('preview and worker reject duplicate normalized entries and ignore paths deeper than the supported root', async () => {
  const files = { ...java, [stone]: a, [stone.replaceAll('/', '\\')]: b };
  expect(() => inspect(files)).toThrow(/duplicate path/);
  await expect(convert(files, 'java-to-bedrock')).rejects.toThrow('Invalid or corrupted ZIP archive');
  const deep = { ['folder/'.repeat(128) + stone]: a };
  expect(() => inspect(deep)).toThrow('INVALID_PACK');
  await expect(convert(deep, 'java-to-java')).rejects.toThrow('INVALID_PACK');
});
