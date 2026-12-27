import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionOptions } from './types';
import { JAVA_VERSIONS } from './versions';

const j = 'assets/minecraft/';
const flat = 'textures/environment/';
const atlas = j + flat + 'celestial/';
const phases = [
  'full_moon', 'waning_gibbous', 'third_quarter', 'waning_crescent',
  'new_moon', 'waxing_crescent', 'first_quarter', 'waxing_gibbous',
].map(id => atlas + 'moon/' + id + '.png');
const sheet = flat + 'moon_phases.png';
const json = (v: unknown) => strToU8(JSON.stringify(v));
const active = (p: string) => !p.startsWith('packbridge-originals');
const modern = '26.4.0', old = '1.12.2', be = '1.26.70';
type Files = Record<string, Uint8Array>;
async function run(src: string, dst: string, files: Files, reverse = false, overrides: Partial<ConversionOptions> = {}) {
  const from = JAVA_VERSIONS.find(v => v.id === src);
  const to = JAVA_VERSIONS.find(v => v.id === dst);
  const meta = from
    ? { 'pack.mcmeta': json({ pack: { pack_format: from.packFormat, description: 'synthetic' } }) }
    : { 'manifest.json': json({ format_version: 2, header: { name: 'synthetic', min_engine_version: src.split('.').map(Number) }, modules: [{ type: 'resources' }] }) };
  const entries = Object.entries({ ...meta, ...files });
  const data = zipSync(Object.fromEntries(reverse ? entries.reverse() : entries));
  const { buffer, report } = await convertBuffer(data.slice().buffer, 'test.zip', {
    direction: from ? to ? 'java-to-java' : 'java-to-bedrock' : to ? 'bedrock-to-java' : 'bedrock-to-bedrock',
    javaVersionId: to?.id ?? from?.id ?? modern, bedrockVersionId: to ? (from ? be : src) : dst,
    sourceJavaVersionId: from?.id, sourceBedrockVersionId: from ? undefined : src,
    enableGuiConversion: false, enableAudioReencode: false, ...overrides,
  });
  return { files: report.convertedCount ? unzipSync(buffer) : {}, report };
}
function mark(width: number, height = width, id = 41, tga = false) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = Math.floor(i / width);
    const side = width / 4;
    const phase = id === -1 ? Math.floor(x / side) + Math.floor(y / side) * 4 : id;
    const u = id === -1 ? x % side : x, v = id === -1 ? y % side : y;
    rgba.set([phase, u, v, (u + v) % 7 ? 151 : 0], 4 * i);
  }
  return (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, rgba);
}
function same(got: Uint8Array, want: Uint8Array) {
  const a = got && decodePngToRgbaSync(got);
  const b = decodePngToRgbaSync(want)!;
  expect(a && [a.width, a.height]).toEqual([b.width, b.height]);
  expect(Buffer.from(a!.rgba).equals(b.rgba)).toBe(true);
}
const moon = (n: number) => Object.fromEntries(phases.map((name, i) => [name, mark(n, n, i)]));
const full = (n: number, tga = false) => mark(4 * n, 2 * n, -1, tga);

it.each([false, true])('splits and joins the Java 1.21.11 sky at exact phase positions, reverse=%s', async reverse => {
  const n = 96;
  const before = { [j + sheet]: full(n), [j + flat + 'sun.png']: mark(48), [j + flat + 'end_flash.png']: mark(33, 51) };
  const next = { ...moon(n), [atlas + 'sun.png']: mark(48), [atlas + 'end_flash.png']: mark(33, 51) };
  for (const [src, dst, input, expected] of [
    ['1.21.9', '1.21.11', before, next], ['1.21.11', '1.21.9', next, before],
  ] as const) {
    const { files, report } = await run(src, dst, input, reverse);
    for (const [name, value] of Object.entries(expected)) same(files[name], value);
    expect(Object.keys(files).filter(p => p.endsWith('.png') && active(p)).sort()).toEqual(Object.keys(expected).sort());
    expect(report.convertedCount).toBe(Object.keys(expected).length + 1);
    expect(report.skippedCount).toBe(0);
    expect(report.errorCount).toBe(0);
  }
});

it('uses the Bedrock sheet and separate Java phase slots, including TGA, without changing sun_vv', async () => {
  const { files, report } = await run(be, modern, {
    [sheet.replace('.png', '.tga')]: full(64, true), [sheet]: full(64),
    [flat + 'sun.tga']: mark(40, 40, 22, true), [flat + 'sun_vv.png']: mark(48),
    [flat + 'end_flash.png']: mark(33),
  });
  for (const [name, v] of Object.entries(moon(64))) same(files[name], v);
  same(files[atlas + 'sun.png'], mark(40, 40, 22));
  same(files[atlas + 'end_flash.png'], mark(33));
  expect(report.details.some(d => d.filename.includes('sun_vv') && d.warning)).toBe(true);
  const out = await run(modern, be, { ...moon(64), [atlas + 'sun.png']: mark(32), [atlas + 'end_flash.png']: mark(33) });
  same(out.files[sheet], full(64));
  same(out.files[flat + 'sun.png'], mark(32));
  same(out.files[flat + 'end_flash.png'], mark(33));
  expect(out.files[flat + 'sun_vv.png']).toBeUndefined();
  const list: string[] = JSON.parse(strFromU8(out.files['textures/textures_list.json']));
  expect(list).toEqual([flat + 'end_flash.png', flat + 'moon_phases.png', flat + 'sun.png']);
});

it.each([old, '1.21.7', '1.21.50'])('does not count end flash as a usable sprite in %s', async dst => {
  const { report } = await run(modern, dst, { [atlas + 'end_flash.png']: mark(16) });
  expect(report.convertedCount).toBe(0);
  expect(report.details.some(d => d.warning && d.reason?.includes('end_flash'))).toBe(true);
});

it('does not invent missing phases, rescale a different-sized phase or flatten an animated one', async () => {
  for (const f of [
    { [phases[3]]: mark(32) }, { ...moon(32), [phases[0]]: mark(64) },
    { ...moon(32), [phases[6] + '.mcmeta']: json({ animation: {} }) },
  ]) {
    const solo = await run(modern, old, f);
    expect(solo.report.convertedCount).toBe(0);
    expect(solo.report.details.find(d => d.filename.includes('/moon/'))?.warning).toBe(true);
    const mixed = await run(modern, old, { ...f, [j + 'textures/block/stone.png']: mark(16) });
    expect(mixed.files[j + sheet]).toBeUndefined();
    for (const [name, v] of Object.entries(f)) expect(mixed.files['packbridge-originals/' + name]).toEqual(v);
  }
});

it('preserves an explicit destination layer and its settings regardless of ZIP order', async () => {
  const m = json({ texture: { blur: true } });
  for (const reverse of [false, true]) {
    const { files, report } = await run(old, modern, {
      [j + sheet]: full(16), [phases[0]]: mark(16), [phases[0] + '.mcmeta']: m,
      [j + flat + 'sun.png']: mark(20), [atlas + 'sun.png']: mark(24),
      [j + flat + 'sun_n.png']: mark(20), [j + flat + 'sun.png.mcmeta']: m,
    }, reverse);
    same(files[phases[0]], mark(16)); same(files[phases[1]], mark(16, 16, 1));
    expect(files[phases[0] + '.mcmeta']).toEqual(m);
    same(files[atlas + 'sun.png'], mark(24));
    expect(files[atlas + 'sun_n.png']).toBeUndefined();
    expect(files[atlas + 'sun.png.mcmeta']).toBeUndefined();
    expect(report.details.find(d => d.filename === j + flat + 'sun.png')?.warning).toBe(true);
  }
});

it('keeps same-size Java attachments with their own colors on a move or sheet change', async () => {
  const m = json({ texture: { blur: true } });
  const { files } = await run(old, modern, {
    [j + flat + 'sun.png']: mark(30), [j + flat + 'sun.png.mcmeta']: m,
    [j + flat + 'sun_n.png']: mark(30, 30, 3), [j + sheet]: full(32), [j + sheet.replace('.png', '_s.png')]: full(32),
  });
  same(files[atlas + 'sun_n.png'], mark(30, 30, 3));
  expect(files[atlas + 'sun.png.mcmeta']).toEqual(m);
  same(files[phases[6].replace('.png', '_s.png')], mark(32, 32, 6));
});

it('does not guess a custom celestial atlas or assign a texture_set alias as the default color', async () => {
  const c = await run(modern, old, {
    [atlas + 'sun.png']: mark(32), [j + 'atlases/celestials.json']: json({ sources: [{ type: 'filter', pattern: {} }] }),
  });
  expect(c.report.convertedCount).toBe(0);
  const b = await run(be, modern, {
    [flat + 'moon_phases.texture_set.json']: json({ 'minecraft:texture_set': {color: 'alt', normal: 'map'} }),
    [flat + 'alt.png']: full(32), [flat + 'map.png']: full(32), [sheet]: full(32),
  }, true, {enablePbrConversion: true});
  expect(b.report.convertedCount).toBe(0);
  expect(b.report.details.some(d => d.warning && d.filename === sheet)).toBe(true);
});

it('retains unrelated custom names and a same-version pack unchanged', async () => {
  const extra = 'assets/my.ns/textures/environment/celestial/sun.png';
  for (const [v,p] of [[old,j + sheet],[modern,phases[2]],[be,flat + 'sun.png']]) {
    const input = { [p]: mark(31) };
    expect((await run(v,v,input)).files[p]).toEqual(input[p]);
  }
  expect((await run(modern,old,{ [extra]: mark(32) })).files[extra]).toEqual(mark(32));
});

const particle = 'textures/particle/';
const legacy = particle + 'particles.png';
const hook = 'textures/entity/fishing_hook.png';
const hook26 = 'textures/entity/fishing/fishing_hook.png';
const sprite = (name: string) => j + particle + name + '.png';
const markSheet = (size: number, k: number, tga = false) => mark(size * k, size * k, 47, tga);

function region(got: Uint8Array, size: number, x: number, y: number, n: number) {
  const img = got && decodePngToRgbaSync(got);
  expect(img && [img.width, img.height]).toEqual([size, size]);
  expect(Math.max(x, y) + size).toBeLessThanOrEqual(n);
  const box = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const u = x + i % size, v = y + Math.floor(i / size);
    box.set([47, u, v, (u + v) % 7 ? 151 : 0], 4 * i);
  }
  expect(Buffer.from(img!.rgba).equals(box)).toBe(true);
}

it.each(['1.14.0', '1.21.11', '26.1.0', modern])('uses the 1.13 particle grid across format 4 and the fishing hook move in %s', async dst => {
  const { files, report } = await run('1.13.0', dst, { [j + legacy]: markSheet(256, 1) });
  expect(Object.keys(files).filter(p => active(p) && p.endsWith('.png'))).toHaveLength(91);
  expect(report.convertedCount).toBe(92);
  expect(files[j + legacy]).toBeUndefined();
  region(files[sprite('flash')], 32, 32, 16, 256);
  region(files[sprite('flame')], 8, 0, 24, 256);
  region(files[sprite('bubble_pop_4')], 16, 64, 131, 256);
  region(files[sprite('sga_z')], 8, 80, 120, 256);
  region(files[sprite('splash_3')], 8, 48, 8, 256);
  region(files[j + (dst.startsWith('26.') ? hook26 : hook)], 8, 8, 16, 256);
});

it('keeps target-native particles separate from sheet attachments and converts between the two Java sheet sizes', async () => {
  for (const reverse of [false, true]) {
    const a = await run('1.13.0', old, { [j + legacy]: markSheet(256, 2) }, reverse);
    region(a.files[j + legacy], 256, 0, 0, 512);
    expect(a.report.details.find(d => d.filename === j + legacy)?.warning).toBe(true);
    expect(a.files['packbridge-originals/' + j + legacy]).toEqual(markSheet(256, 2));
    const q = await run(old, modern, {
      [j + legacy]: markSheet(128, 2),
      [j + legacy.replace('.png', '_n.png')]: markSheet(128, 2),
      [sprite('flame')]: mark(33),
    }, reverse);
    same(q.files[sprite('flame')], mark(33));
    expect(q.files[sprite('flame_n')]).toBeUndefined();
    region(q.files[sprite('heart')], 16, 0, 80, 256);
    region(q.files[sprite('heart_n')], 16, 0, 80, 256);
    expect(q.files[sprite('nautilus')]).toBeUndefined();
    expect(q.files[sprite('bubble_pop_4')]).toBeUndefined();
  }
});

it.each([true, false])('extracts independent Bedrock particle cells and rain splashes, not the precipitation sheet, TGA=%s', async tga => {
  const name = tga ? legacy.slice(0, -3) + 'tga' : legacy;
  const src = markSheet(128, 3, tga);
  const { files, report } = await run(be, modern, { [name]: src }, tga);
  for (const [key, x, y] of [['bubble', 0, 16], ['flame', 0, 24], ['heart', 0, 40], ['angry', 8, 40],
    ['glint', 16, 40], ['splash_0', 24, 8], ['splash_3', 48, 8], ['drip_fall', 8, 56], ['note', 0, 32]] as const) {
    region(files[sprite(key)], 24, 3 * x, 3 * y, 384);
  }
  expect(files[j + legacy]).toBeUndefined();
  expect(files[sprite('critical_hit')]).toBeUndefined();
  expect(files[j + flat + 'rain.png']).toBeUndefined();
  expect(files['packbridge-originals/' + name]).toEqual(src);
  expect(report.details.some(d => d.filename === name && d.warning)).toBe(true);
});

it('rejects false particle conversions for missing sheet data, noninteger grid scales and unverified versions', async () => {
  for (const [src, dst, f] of [
    [modern, old, { [sprite('flame')]: mark(16) }],
    [modern, be, { [sprite('heart')]: mark(16) }],
    [be, modern, { [legacy]: mark(129) }],
    ['1.26.71', modern, { [legacy]: mark(128) }],
    ['1.13.0', modern, { [j + legacy]: mark(256, 512) }],
    ['1.13.0', modern, { [j + legacy]: mark(256), [j + legacy + '.mcmeta']: json({ animation: {} }) }],
  ] as const) {
    const { report } = await run(src, dst, f);
    expect(report.convertedCount).toBe(0);
    expect(report.details.some(d => d.reason?.toLowerCase().includes('particle') && d.warning)).toBe(true);
  }
});

it('respects custom particle bindings and unrelated files', async () => {
  const other = j + 'textures/block/stone.png';
  const f = await run(be, modern, {
    [legacy]: markSheet(128, 1), 'particles/not_flame.json': json({
      particle_effect: { description: { identifier: 'minecraft:basic_flame_particle' } },
    }),
    'textures/blocks/stone.png': mark(16),
  });
  expect(f.files[sprite('flame')]).toBeUndefined();
  region(f.files[sprite('heart')], 8, 0, 40, 128);
  same(f.files[other], mark(16));
  const native = await run(modern, modern, { [sprite('heart')]: mark(15), [sprite('heart_n')]: mark(19) });
  same(native.files[sprite('heart')], mark(15));
  same(native.files[sprite('heart_n')], mark(19));
});

it('assembles only complete Java particle sheets and keeps coverage tied to the real grid', async () => {
  const sprites: Files = {};
  for (const [name, x, y, size] of [['flash', 32, 16, 32], ['bubble_pop_2', 32, 131, 16], ['flame', 0, 24, 8]] as const) {
    sprites[sprite(name)] = mark(size, size, x + y);
  }
  for (const code of 'abcdefghijklmnopqrstuvwxyz') sprites[sprite('sga_' + code)] = mark(8);
  for (const kind of ['generic', 'glitter', 'effect', 'spell', 'spark', 'bubble_pop', 'splash']) {
    const count = kind === 'splash' ? 4 : kind === 'bubble_pop' ? 5 : 8;
    for (let i = 0; i < count; i++) sprites[sprite(kind + '_' + i)] ??= mark(kind === 'bubble_pop' ? 16 : 8);
  }
  for (const kind of ['bubble', 'lava', 'enchanted_hit', 'critical_hit', 'damage', 'note', 'heart', 'angry', 'glint',
    'drip_fall', 'drip_hang', 'drip_land', 'nautilus']) sprites[sprite(kind)] = mark(8);
  sprites[j + hook26] = mark(8, 8, 130);
  expect(Object.keys(sprites)).toHaveLength(91);
  for (const reverse of [false, true]) {
    const { files, report } = await run(modern, '1.13.0', sprites, reverse);
    const img = decodePngToRgbaSync(files[j + legacy])!;
    expect(img.width).toBe(256);
    const pixel = (x: number, y: number) => Array.from(img.rgba.subarray((256 * y + x) * 4, (256 * y + x + 1) * 4));
    expect(pixel(33, 17)).toEqual([48, 1, 1, 151]);
    expect(pixel(1, 24)).toEqual([24, 1, 0, 151]);
    expect(pixel(34, 133)).toEqual([163, 2, 2, 151]);
    expect(pixel(10, 19)).toEqual([130, 2, 3, 151]);
    expect(pixel(201, 201)).toEqual([0, 0, 0, 0]);
    expect(report.convertedCount).toBe(2);
    expect(report.details.filter(d => d.outputPath === j + legacy)).toHaveLength(91);
    const partial = { ...sprites };
    delete partial[sprite('heart')];
    const incomplete = await run(modern, '1.13.0', partial, reverse);
    expect(incomplete.report.convertedCount).toBe(0);
    // The N and S glyphs are real colors, despite their PBR-like suffix.
    for (const id of ['sga_n', 'sga_s']) {
      expect(incomplete.report.details.find(d => d.filename === sprite(id))?.reason).toContain('Particle sheet');
    }
  }
});

it('does not let stray sidecars switch the settings of relocated artwork', async () => {
  const m = json({ animation: {} });
  const { files, report } = await run(old, modern, {
    [j + sheet]: full(16), [phases[3] + '.mcmeta']: m, [phases[4].replace('.png', '_s.png')]: mark(16),
    [j + flat + 'sun.png']: mark(32), [atlas + 'sun.png.mcmeta']: m,
  });
  for (const path of [phases[3] + '.mcmeta', phases[4].replace('.png', '_s.png'), atlas + 'sun.png.mcmeta']) {
    expect(files[path]).toBeUndefined();
    expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
  }
  same(files[phases[3]], mark(16, 16, 3));
});

it('retains end flash for a verified unlisted Bedrock source but never extrapolates from 1.26.4', async () => {
  const payload = { [flat + 'end_flash.png']: mark(16), [legacy]: markSheet(128, 1) };
  const oldJE = await run('1.26.40', old, payload);
  expect(oldJE.files[j + flat + 'end_flash.png']).toBeUndefined();
  const other = await run('1.26.40', modern, payload);
  same(other.files[atlas + 'end_flash.png'], mark(16));
  region(other.files[sprite('bubble')], 8, 0, 16, 128);
  const unknown = await run('1.26.4', modern, payload);
  expect(unknown.report.convertedCount).toBe(0);
});

it('keeps a defined emitter only if its binding matches, including aliases and unchanged rain splash UVs', async () => {
  const definition = (id: string, uv: number[]) => json({
    particle_effect: {
      description: { identifier: 'minecraft:' + id, basic_render_parameters: { material: 'particles_alpha', texture: 'textures/particle/particles' } },
      components: { 'minecraft:particle_appearance_billboard': { uv: { texture_width: 128, texture_height: 128, uv, uv_size: [8, 8] } } },
    },
  });
  const { files } = await run(be, modern, {
    [legacy]: markSheet(128, 1), 'particles/alt.json': definition('heart_particle', [0, 40]),
    'particles/changed.json': definition('basic_flame_particle', [0, 41]),
  });
  region(files[sprite('heart')], 8, 0, 40, 128);
  region(files[sprite('splash_1')], 8, 32, 8, 128);
  expect(files[sprite('flame')]).toBeUndefined();
});

it('uses the valid TGA when a PNG with a broken header is also present', async () => {
  for (const reverse of [true, false]) {
    const a = await run(be, modern, { [sheet]: new Uint8Array(45), [sheet.replace('.png', '.tga')]: full(16, true) }, reverse);
    same(a.files[phases[1]], mark(16, 16, 1));
    expect(a.report.details.filter(d => d.filename === sheet)).toHaveLength(1);
  }
});

it('does not give credit to Java particle JSON or effects absent from the old destination', async () => {
  for (const [id, dst] of [['damage', '1.8.0'], ['bubble_pop_0', old], ['nautilus', old], ['flame', old]]) {
    const { report } = await run(modern, dst, {
      [sprite(id)]: mark(8), [j + 'particles/' + id + '.json']: json({ textures: ['minecraft:' + id] }),
    });
    expect(report.convertedCount).toBe(0);
    expect(report.details.filter(d => d.filename.includes('particle') && d.warning)).toHaveLength(2);
  }
  const a = await run('1.8.0', modern, { [j + legacy]: markSheet(128, 1) });
  expect(a.files[sprite('damage')]).toBeUndefined();
  region(a.files[sprite('heart')], 8, 0, 40, 128);
});

it('does not discard valid colors because of a missing or animated companion', async () => {
  const { files } = await run('1.13.0', modern, {
    [j + legacy]: markSheet(256, 1), [j + legacy.replace('.png', '_n.png.mcmeta')]: json({ animation: {} }),
    [j + sheet]: full(16), [j + sheet.replace('.png', '_s.png')]: full(16),
    [j + sheet.replace('.png', '_s.png.mcmeta')]: json({ animation: {} }),
  });
  region(files[sprite('flame')], 8, 0, 24, 256);
  same(files[phases[4]], mark(16, 16, 4));
  expect(files[sprite('flame_n')]).toBeUndefined();
  expect(files[phases[4].replace('.png', '_s.png')]).toBeUndefined();
});

it.each([true, false])('keeps the flat Java hook and Bedrock hook geometry out of unrelated slots (model %s)', async enabled => {
  for (const [src, dst, path, image] of [
    [modern, be, j + hook26, mark(8)],
    ['1.14.0', be, j + hook, mark(16)],
    [be, modern, 'textures/entity/fishhook.png', mark(24, 3)],
    [be, old, 'textures/entity/fishhook.tga', mark(48, 6, 15, true)],
  ] as const) {
    const opts = { enableModelConversion: enabled, enablePbrConversion: true };
    const { report, files } = await run(src, dst, { [path]: image, [src === be ? 'textures/blocks/stone.png' : j + 'textures/block/stone.png']: mark(16) }, enabled, opts);
    expect(Object.keys(files).filter(p => active(p) && /(?:fishhook|fishing_hook|particles)\./.test(p))).toEqual([]);
    const held = report.details.filter(d => d.filename === path);
    expect(held).toHaveLength(1);
    expect(held[0]).toMatchObject({ status: 'skipped', warning: true });
    expect(held[0].reason).toMatch(/hook/i);
    expect(files['packbridge-originals/' + path]).toEqual(image);
    expect(report.errorCount).toBe(0);
  }
});

it.each([[be, old], [old, be]])('flags partial 128-grid reuse between %s and %s and keeps the source', async (src, dst) => {
  const p = 'textures/particle/particles.png', path = (src === be ? '' : j) + p;
  const marked = mark(128);
  const { files, report } = await run(src, dst, { [path]: marked });
  same(files[(src === be ? j : '') + p], marked);
  expect(report.details.find(d => d.filename === path)).toMatchObject({ warning: true, status: 'converted' });
  expect(files['packbridge-originals/' + path]).toEqual(marked);
  const malformed = await run(src, dst, { [path]: mark(128, 96) });
  expect(malformed.report.convertedCount).toBe(0);
  const unknown = await run(src === be ? '1.26.71' : old, dst === be ? '1.26.71' : old, { [path]: marked });
  expect(unknown.report.convertedCount).toBe(0);
});
