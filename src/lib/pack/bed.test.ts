import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';
import type { ConversionOptions } from './types';

const be = 'textures/entity/bed/';
const je = 'assets/minecraft/' + be;
const colors = 'white orange magenta light_blue yellow lime pink gray silver cyan purple blue brown green red black'.split(' ');
const json = (value: unknown) => strToU8(JSON.stringify(value));
const source = { direction: 'bedrock-to-java', sourceBedrockVersionId: '1.26.70', javaVersionId: '1.12.2' } as const;
const reverse = { direction: 'java-to-bedrock', sourceJavaVersionId: '1.12.2', bedrockVersionId: '1.26.70' } as const;

async function convert(files: Record<string, Uint8Array>, opts: Partial<ConversionOptions>, flip = false) {
  const entries = Object.entries(files);
  const archive = zipSync(Object.fromEntries(flip ? entries.reverse() : entries), { level: 0 });
  const result = await convertBuffer(archive.slice().buffer, 'marker.zip', {
    enableGuiConversion: false, enableAudioReencode: false, ...source, ...opts,
  });
  return { out: unzipSync(result.buffer), report: result.report };
}

// Independent oracle: paint the same surface in each model's own local axes.
// The normal identifies a leg face. Pixel coordinates and partial alpha reveal flips and transposes.
function marker(java: boolean, scale = 1, tag = 0) {
  const width = 64 * scale;
  const bytes = new Uint8Array(width * width * 4);
  function rect(u: number, v: number, w: number, h: number, paint: (x: number, y: number) => number[]) {
    for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) {
      bytes.set(paint(x, y), ((v * scale + y) * width + u * scale + x) * 4);
    }
  }
  for (const half of [0, 1]) {
    const row = 6 + half * (java ? 22 : 16);
    rect(6 + half * 16, java ? 22 * half : 0, 16, 6, (x, y) => [70 + half, x, y, 255]);
    rect(0, row, 44, 16, (x, y) => [tag + half, x, y, x % 17 === 0 ? 0 : x === y ? 123 : 255]);
  }
  const radius = 3 * scale - 1;
  // Board corners in head-left, head-right, foot-left, foot-right order.
  for (let corner = 0; corner < 4; corner++) {
    const u = java ? 50 : (corner % 2) * 12;
    const v = java ? [6, 18, 0, 12][corner] : (corner < 2 ? 38 : 44);
    // Box net: outward normal, increasing U and increasing V (signed axes).
    for (const [du, dv, n, a, b] of [
      [3, 0, -2, 1, -3], [6, 0, 2, 1, -3], [0, 3, -1, -3, 2],
      [3, 3, -3, 1, 2], [6, 3, 1, 3, 2], [9, 3, 3, -1, 2],
    ]) {
      rect(u + du, v + dv, 3, 3, (x, y) => {
        let point = [0, 0, 0];
        for (const [axis, value] of [[n, radius + 1], [a, 2 * x - radius], [b, 2 * y - radius]]) {
          point[Math.abs(axis) - 1] = Math.sign(axis) * value;
        }
        if (java) {
          point = [point[0], -point[2], point[1]];
          for (let q = [1, 2, 0, 3][corner]; q > 0; q--) point = [-point[1], point[0], point[2]];
        }
        const [i, j, k] = point;
        return [128 + i, 128 + j, 128 + k, 201 + corner];
      });
    }
  }
  return { width, bytes, png: encodeRgbaToPngSync(width, width, bytes) };
}

function matches(actual: Uint8Array, expected: ReturnType<typeof marker>) {
  expect(actual).toBeDefined();
  const { width, height, rgba } = decodePngToRgbaSync(actual)!;
  expect([width, height]).toEqual([expected.width, expected.width]);
  const first = rgba.findIndex((v, i) => v !== expected.bytes[i]);
  expect(first, 'first different RGBA byte').toBe(-1);
}

it.each([1, 2, 3, 4, 8, 16])('moves the foot and orients all 24 leg faces in both directions at %ix', async scale => {
  const b = marker(false, scale);
  const j = marker(true, scale);
  const { out, report } = await convert({ [be + 'blue.png']: b.png }, source);
  matches(out[je + 'blue.png'], j);
  expect(report.details.filter(d => d.warning)).toEqual([]);
  matches((await convert({ [je + 'blue.png']: j.png }, reverse)).out[be + 'blue.png'], b);
});

it.each([true, false, undefined])('uses the placed bed for all dyes independently of model Beta (%s)', async enableModelConversion => {
  const files = Object.fromEntries(colors.map((c, i) => [be + c + '.png', marker(false, 1, i + 1).png]));
  const { out, report } = await convert(files, { ...source, enableModelConversion }, !enableModelConversion);
  colors.forEach((c, i) => matches(out[je + c + '.png'], marker(true, 1, i + 1)));
  expect(report.details.filter(d => d.outputPath?.startsWith(je))).toHaveLength(16);
  expect(report.errorCount).toBe(0);
});

it('keeps the PNG winner, TGA fallback, silver rename and companion aligned', async () => {
  const b = marker(false, 2, 2);
  const rival = marker(false, 2, 66);
  const tga = encodeRgbaToTgaSync(b.width, b.width, rival.bytes);
  for (const flip of [true, false]) {
    const { out, report } = await convert({
      [be + 'silver.png']: b.png, [be + 'silver.tga']: tga, [be + 'red.tga']: tga,
      [be + 'silver_mer.png']: b.png, [be + 'silver_normal.png']: marker(false).png,
    }, { ...source, javaVersionId: '1.13.0', enablePbrConversion: true, enableModelConversion: false }, flip);
    matches(out[je + 'light_gray.png'], marker(true, 2, 2));
    matches(out[je + 'red.png'], marker(true, 2, 66));
    expect(out[je + 'light_gray_n.png']).toBeUndefined();
    expect(report.details.find(d => d.filename.endsWith('silver_normal.png'))).toMatchObject({ status: 'skipped', warning: true });
    const spec = decodePngToRgbaSync(out[je + 'light_gray_s.png'])!;
    expect(spec.rgba[(80 * 128 + 13) * 4]).toBe(255 - 24);
  }
});

it('changes only the active silver bed spelling at the 1.13 boundary and keeps same-edition sheets intact', async () => {
  const j = marker(true).png;
  for (const back of [false, true]) {
    const [a, b] = back ? ['1.13.0', '1.12.2'] : ['1.12.2', '1.13.0'];
    const [from, to] = back ? ['light_gray', 'silver'] : ['silver', 'light_gray'];
    const { out } = await convert({ [je + from + '.png']: j, [je + from + '_s.png']: j },
      { direction: 'java-to-java', sourceJavaVersionId: a, javaVersionId: b });
    expect(out[je + to + '.png']).toEqual(j);
    expect(out[je + to + '_s.png']).toEqual(j);
  }
});

it('preserves uncertain layouts with a reason and leaves other assets alone', async () => {
  const b = marker(false).png;
  const rect = encodeRgbaToPngSync(128, 64, new Uint8Array(128 * 64 * 4).fill(95));
  const rails = marker(false);
  rails.bytes[(5 * 64 + 41) * 4 + 3] = 255;
  const railPng = encodeRgbaToPngSync(64, 64, rails.bytes);
  for (const [image, opts, extra] of [
    [rect, source, {}], [railPng, source, {}],
    [b, { ...source, javaVersionId: '1.11.0' }, {}],
    [b, { ...source, javaVersionId: '26.2.0' }, {}],
    [b, { ...source, sourceBedrockVersionId: '1.26.71' }, {}],
    [b, { ...source, sourceBedrockVersionId: '1.17.0' }, {}],
    [b, source, { 'models/entity/bed.geo.json': json({ 'minecraft:geometry': [{ description: { identifier: 'geometry.bed' } }] }) }],
  ] as const) {
    const { out, report } = await convert({ ...extra, [be + 'blue.png']: image, [be + 'custom.png']: b }, opts);
    expect(out[je + 'blue.png']).toEqual(image);
    expect(out[je + 'custom.png']).toEqual(b);
    expect(report.details.find(d => d.filename === be + 'blue.png')).toMatchObject({ warning: true, reason: expect.stringMatching(/bed/i) });
  }
});

it('keeps the source renderer’s silver color and material together instead of using lexical ZIP order', async () => {
  for (const flip of [false, true]) {
    const active = marker(false, 1, 7);
    const other = marker(false, 1, 101);
    const { out, report } = await convert({
      [be + 'light_gray.png']: other.png, [be + 'light_gray_mer.png']: other.png,
      [be + 'silver.png']: active.png, [be + 'silver_mer.png']: active.png,
    }, { ...source, enablePbrConversion: true }, flip);
    matches(out[je + 'silver.png'], marker(true, 1, 7));
    expect(decodePngToRgbaSync(out[je + 'silver_s.png'])!.rgba[(29 * 64 + 8) * 4 + 1]).toBe(13);
    expect(report.details.filter(d => d.filename.includes('light_gray') && d.warning && d.status === 'skipped')).toHaveLength(2);

    const withBoth = { [je + 'silver.png']: marker(true, 1, 7).png, [je + 'light_gray.png']: marker(true, 1, 101).png };
    matches((await convert(withBoth, reverse, flip)).out[be + 'silver.png'], active);
    matches((await convert(withBoth, { ...reverse, sourceJavaVersionId: '1.13.0' }, flip)).out[be + 'silver.png'], other);
    const current = await convert(withBoth, { direction: 'java-to-java', sourceJavaVersionId: '1.12.2', javaVersionId: '1.13.0' }, flip);
    matches(current.out[je + 'light_gray.png'], marker(true, 1, 7));
  }
});

it('keeps custom bed UVs, does not change same-version assets and reports missing Bedrock evidence', async () => {
  const j = marker(true).png;
  const files = { [je + 'red.png']: j, 'assets/minecraft/optifine/cem/bed.jem': json({ texture: 'textures/entity/bed/red' }) };
  const result = await convert(files, { ...reverse, enableModelConversion: true });
  expect(result.out[be + 'red.png']).toEqual(j);
  expect(result.report.details.find(d => d.filename === je + 'red.png')?.warning).toBe(true);

  const b = marker(false).png;
  for (const target of ['1.26.70', '1.26.71']) {
    const { out, report } = await convert({ [be + 'blue.png']: b }, { direction: 'bedrock-to-bedrock', bedrockVersionId: target });
    expect(out[be + 'blue.png']).toEqual(b);
    expect(!!report.details.find(d => d.filename === be + 'blue.png')?.warning).toBe(target === '1.26.71');
  }
});

it('aligns a referenced color alias, rotates tangent normals and does not create orphan maps', async () => {
  const data = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([104, 164, 255, 255], i);
  const normal = encodeRgbaToPngSync(64, 64, data);
  const { out, report } = await convert({
    [be + 'red.texture_set.json']: json({ 'minecraft:texture_set': { color: 'pattern', normal: 'red_normal' } }),
    [be + 'pattern.png']: marker(false).png, [be + 'red_normal.png']: normal, [be + 'blue_mer.png']: normal,
  }, { ...source, enablePbrConversion: true });
  matches(out[je + 'red.png'], marker(true));
  expect(out[je + 'blue_s.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === be + 'blue_mer.png')).toMatchObject({ status: 'skipped', warning: true });
  const map = decodePngToRgbaSync(out[je + 'red_n.png'])!.rgba;
  const xy = (x: number, y: number) => [...map.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 2)];
  expect(xy(8, 38)).toEqual([104, 164]);
  expect(xy(50, 3)).toEqual([164, 151]);
  expect(xy(56, 0)).toEqual([151, 164]);
  const back = await convert({ [je + 'red.png']: out[je + 'red.png'], [je + 'red_n.png']: out[je + 'red_n.png'] },
    { ...reverse, enablePbrConversion: true });
  expect(JSON.parse(strFromU8(back.out['textures/textures_list.json'])))
    .toEqual(Object.keys(back.out).filter(k => k.startsWith('textures/') && /\.(png|tga)$/.test(k)).sort());
  const rotated = decodePngToRgbaSync(back.out[be + 'red_normal.png'])!.rgba;
  const offset = 47 * 64 * 4;
  expect([...rotated.subarray(offset, offset + 2)]).toEqual([104, 164]);
});

it('rejects material channels bound to a different bed color and keeps other textures', async () => {
  const { out, report } = await convert({
    [be + 'red.texture_set.json']: json({ 'minecraft:texture_set': { color: 'pattern', normal: 'red_normal' } }),
    [be + 'red.png']: marker(false).png, [be + 'pattern.png']: marker(false, 1, 5).png,
    [be + 'red_normal.png']: marker(false).png, 'textures/items/bed_red.png': marker(false).png,
  }, { ...source, enablePbrConversion: true, javaVersionId: '1.21.4' });
  matches(out[je + 'red.png'], marker(true));
  expect(out[je + 'red_n.png']).toBeUndefined();
  expect(report.details.find(d => d.filename === be + 'red_normal.png')).toMatchObject({ warning: true, status: 'skipped' });
  expect(out['assets/minecraft/textures/item/red_bed.png']).toEqual(marker(false).png);
});

it('does not apply a sheet rule to separate legacy blocks or 26.2 block faces', async () => {
  for (const [version, path] of [
    ['1.11.0', 'blocks/bed_head_top.png'], ['26.2.0', 'block/blue_bed_head_up.png'],
  ]) {
    const { out, report } = await convert({ ['assets/minecraft/textures/' + path]: marker(true).png },
      { direction: 'java-to-java', sourceJavaVersionId: version, javaVersionId: '1.12.2' });
    expect(out[je + 'blue.png']).toBeUndefined();
    expect(report.details.find(d => d.filename.endsWith(path))).toMatchObject({ status: 'skipped', warning: true });
  }
});
