import { expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync } from './processors/image';

const je = 'assets/minecraft/textures/';
const toJson = (v: unknown) => strToU8(JSON.stringify(v));
const png = (w: number, h: number, c = [10, 20, 30, 255]) => encodeRgbaToPngSync(w, h, new Uint8Array(w * h * 4).map((_, i) => c[i % 4]));
const tga = (w: number, h: number, c = [10, 20, 30, 255]) => encodeRgbaToTgaSync(w, h, new Uint8Array(w * h * 4).map((_, i) => c[i % 4]));
const manifest = (v = [1, 26, 70]) => ({ 'manifest.json': toJson({ format_version: 2, header: { name: 'S', min_engine_version: v } }) });
const mcmeta = { 'pack.mcmeta': toJson({ pack: { pack_format: 104, description: 'S' } }) };

async function run(direction: 'java-to-bedrock' | 'bedrock-to-java', files: Record<string, Uint8Array>, pbr = true, engine = [1, 26, 70]) {
  const input = { ...(direction === 'java-to-bedrock' ? mcmeta : manifest(engine)), ...files };
  const out = await convertBuffer(zipSync(input).slice().buffer, 'p.zip', {
    direction, javaVersionId: '26.4.0', bedrockVersionId: '1.26.70',
    enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: true, enablePbrConversion: pbr,
  });
  return { ...out, files: unzipSync(out.buffer) };
}
function dims(files: Record<string, Uint8Array>, path: string) {
  const b = files[path];
  if (!b) return undefined;
  const img = /\.tga$/i.test(path) ? decodeTgaToRgba(b) : decodePngToRgbaSync(b);
  return img ? [img.width, img.height] : undefined;
}
const textureSet = (files: Record<string, Uint8Array>, path: string) => JSON.parse(new TextDecoder().decode(files[path]))['minecraft:texture_set'];

for (const engine of [[1, 26, 60], [1, 26, 70], [1, 26, 71]]) {
  it(`B2J zombie ${engine.join('.')}: diffuse and PBR companions share 128x128`, async () => {
    const r = await run('bedrock-to-java', {
      'textures/entity/zombie/zombie.tga': tga(128, 64),
      'textures/entity/zombie/zombie_normal.png': png(128, 64),
      'textures/entity/zombie/zombie_mers.tga': tga(128, 64),
    }, true, engine);
    const base = je + 'entity/zombie/zombie';
    expect(dims(r.files, base + '.png')).toEqual([128, 128]);
    expect(dims(r.files, base + '_n.png')).toEqual([128, 128]);
    expect(dims(r.files, base + '_s.png')).toEqual([128, 128]);
  });
}

it('J2B zombie: diffuse, normal and mers share 128x64', async () => {
  const r = await run('java-to-bedrock', {
    [je + 'entity/zombie/zombie.png']: png(128, 128),
    [je + 'entity/zombie/zombie_n.png']: png(128, 128),
    [je + 'entity/zombie/zombie_s.png']: png(128, 128),
  });
  const base = 'textures/entity/zombie/zombie';
  expect(dims(r.files, base + '.png')).toEqual([128, 64]);
  const ts = textureSet(r.files, base + '.texture_set.json');
  for (const ref of Object.values(ts) as string[]) {
    const f = Object.keys(r.files).find(k => k.startsWith('textures/entity/zombie/' + ref + '.') && !k.endsWith('.json'));
    expect(f, ref).toBeDefined();
    expect(dims(r.files, f!), ref).toEqual([128, 64]);
  }
});

for (const order of ['legacy-first', 'v2-first']) {
  it(`zombie villager v2 beats legacy with PBR (${order})`, async () => {
    const legacy = {
      'textures/entity/zombie_villager/zombie_villager.tga': tga(64, 64, [1, 1, 1, 255]),
      'textures/entity/zombie_villager/zombie_villager_normal.png': png(64, 64),
      'textures/entity/zombie_villager/zombie_villager_mers.tga': tga(64, 64),
    };
    const v2 = {
      'textures/entity/zombie_villager2/zombie-villager.tga': tga(64, 64, [2, 2, 2, 255]),
      'textures/entity/zombie_villager2/zombie-villager_normal.png': png(64, 64, [200, 200, 200, 255]),
    };
    const files = order === 'legacy-first' ? { ...legacy, ...v2 } : { ...v2, ...legacy };
    const r = await run('bedrock-to-java', files);
    const out = je + 'entity/zombie_villager/zombie_villager';
    const diffuse = decodePngToRgbaSync(r.files[out + '.png'])!;
    expect(Array.from(diffuse.rgba.subarray(0, 3))).toEqual([2, 2, 2]);
    const n = r.files[out + '_n.png'] && decodePngToRgbaSync(r.files[out + '_n.png'])!;
    if (n) expect(n.rgba[0]).toBeGreaterThan(150);
    expect(r.files[out + '_s.png']).toBeUndefined();
  });
}


it('B2J sheep: PBR maps whose size cannot match the split Java sheep are warning-skipped', async () => {
  const r = await run('bedrock-to-java', {
    'textures/entity/sheep/sheep.tga': tga(64, 64),
    'textures/entity/sheep/sheep_normal.png': png(64, 64),
    'textures/entity/sheep/sheep_mers.tga': tga(64, 64),
  });
  const base = je + 'entity/sheep/sheep';
  const d = dims(r.files, base + '.png');
  for (const suffix of ['_n', '_s']) {
    const x = dims(r.files, base + suffix + '.png');
    if (x) expect(x).toEqual(d);
  }
});

it('PBR OFF output is unchanged by zombie PBR files', async () => {
  const base = { 'textures/entity/zombie/zombie.tga': tga(128, 64) };
  const a = await run('bedrock-to-java', base, false);
  const b = await run('bedrock-to-java', { ...base, 'textures/entity/zombie/zombie_normal.png': png(128, 64) }, false);
  expect(Object.keys(b.files).filter(k => k.endsWith('.png')).sort()).toEqual(Object.keys(a.files).filter(k => k.endsWith('.png')).sort());
});

it.each([false, true])('uses the pack 84 plain shield boundary, including PBR (models=%s)', async enableModelConversion => {
  const flat = je + 'entity/shield_base_nopattern';
  const nested = je + 'entity/shield/shield_base_nopattern';
  const be = 'textures/entity/shield';
  const plain = png(64, 64);
  const other = png(64, 64, [200, 10, 40, 255]);
  for (const [javaVersionId, format, valid, wrong] of [
    ['1.21.11', 75, flat, nested], ['26.1.0', 84, nested, flat],
  ] as const) {
    const options = { javaVersionId, bedrockVersionId: '1.26.70', enableGuiConversion: false, enableAudioReencode: false, enableModelConversion, enablePbrConversion: true };
    const forward = await convertBuffer(zipSync({
      'pack.mcmeta': toJson({ pack: { pack_format: format, description: 'test' } }),
      [valid + '.png']: plain, [valid + '_n.png']: plain,
      [wrong + '.png']: other, [wrong + '_s.png']: other,
      [valid.replace('_nopattern', '.png')]: other, [je + 'entity/shield/creeper.png']: other,
    }).slice().buffer, 'shield.zip', { ...options, direction: 'java-to-bedrock' });
    const files = unzipSync(forward.buffer);
    expect(decodePngToRgbaSync(files[be + '.png'])!.rgba[0]).toBe(10);
    expect(files[be + '_normal.png']).toBeDefined();
    expect(files[be + '_mer.png']).toBeUndefined();
    expect(files[be + '_patterns/creeper.png']).toBeDefined();
    expect(forward.report.details.filter(d => d.status === 'skipped' && d.warning && d.filename.includes('shield_base'))).toHaveLength(3);
    const back = await convertBuffer(zipSync({
      ...manifest(), [be + '.tga']: tga(64, 64), [be + '_normal.png']: plain,
    }).slice().buffer, 'shield.mcpack', { ...options, direction: 'bedrock-to-java' });
    const out = unzipSync(back.buffer);
    expect(out[valid + '.png']).toBeDefined();
    expect(out[valid + '_n.png']).toBeDefined();
    expect(out[wrong + '.png']).toBeUndefined();
  }
});

it.each([false, true])('uses only the winning adult zombie villager colour for PBR (reverse=%s)', async reverse => {
  const old = 'textures/entity/zombie_villager/zombie_villager';
  const modern = 'textures/entity/zombie_villager2/zombie-villager';
  const out = je + 'entity/zombie_villager/zombie_villager';
  const color = png(64, 64);
  const legacy = { [old + '.png']: color, [old + '_normal.png']: color, [old + '_mers.tga']: tga(64, 64) };
  const inactive = {
    ['subpacks/low/' + modern + '.png']: color,
    'subpacks/high/textures/blocks/stone.png': color,
    'subpacks/high/textures/blocks/dirt.png': color,
  };
  for (const extra of [{ [modern + '.png']: color }, { [modern + '_normal.png']: color }, inactive, {}]) {
    const entries = Object.entries({ ...legacy, ...extra });
    const r = await run('bedrock-to-java', Object.fromEntries(reverse ? entries.reverse() : entries));
    const v2Wins = (modern + '.png') in extra;
    expect(r.files[out + '.png']).toBeDefined();
    for (const suffix of ['_n.png', '_s.png']) expect(!!r.files[out + suffix]).toBe(!v2Wins);
    if (v2Wins) expect(r.report.details.filter(d => d.filename.startsWith(old + '_') && d.status === 'skipped' && d.warning)).toHaveLength(2);
  }
});

it.each(['zombie', 'husk'])('preserves custom %s UVs and never pads or crops mismatched companions', async mob => {
  const b = 'textures/entity/zombie/' + mob;
  const j = je + 'entity/zombie/' + mob;
  const color = png(64, 64);
  const forward = await run('java-to-bedrock', {
    ['assets/minecraft/optifine/cem/' + mob + '.jem']: toJson({ models: [] }),
    [j + '.png']: color, [j + '_n.png']: color, [j + '_s.png']: png(128, 128),
  });
  expect(dims(forward.files, b + '_normal.png')).toEqual([64, 64]);
  expect(forward.files[b + '_mer.png']).toBeUndefined();
  expect(textureSet(forward.files, b + '.texture_set.json').normal).toBe(mob + '_normal');
  const back = await run('bedrock-to-java', {
    ['entity/' + mob + '.entity.json']: toJson({ 'minecraft:client_entity': { description: { identifier: 'minecraft:' + mob } } }),
    [b + '.png']: color, [b + '_normal.png']: png(64, 32), [b + '_mers.tga']: tga(64, 64),
  });
  expect(back.files[j + '_n.png']).toBeUndefined();
  expect(dims(back.files, j + '_s.png')).toEqual([64, 64]);
  expect(back.report.details.find(d => d.filename === b + '_normal.png')?.warning).toBe(true);
});

it.each([false, true])('rejects orphan and wrong-scale zombie PBR without an orphan texture set (colour=%s)', async withColor => {
  const b = 'textures/entity/zombie/zombie';
  const j = je + 'entity/zombie/zombie';
  const forward = await run('java-to-bedrock', {
    ...(withColor ? { [j + '.png']: png(64, 64) } : {}), [j + '_n.png']: png(128, 128),
  });
  expect(forward.files[b + '_normal.png']).toBeUndefined();
  expect(forward.files[b + '.texture_set.json']).toBeUndefined();
  expect(forward.report.details.find(d => d.filename === j + '_n.png')?.warning).toBe(true);
  const back = await run('bedrock-to-java', {
    ...(withColor ? { [b + '.png']: png(64, 32) } : {}), [b + '_normal.png']: png(64, 64),
  });
  expect(back.files[j + '_n.png']).toBeUndefined();
  expect(back.report.details.find(d => d.filename === b + '_normal.png')?.warning).toBe(true);
});

it('keeps 3x husk UVs and skips a different-density heightmap before composing the normal', async () => {
  const b = 'textures/entity/zombie/husk';
  const j = je + 'entity/zombie/husk';
  const r = await run('bedrock-to-java', {
    [b + '.tga']: tga(192, 96),
    [b + '_normal.png']: png(192, 96, [80, 140, 30, 255]),
    [b + '_heightmap.png']: png(64, 32),
    [b + '.texture_set.json']: toJson({ 'minecraft:texture_set': {
      color: 'husk', normal: 'husk_normal', heightmap: 'husk_heightmap', metalness_emissive_roughness: [20, 30, 40],
    } }),
  });
  const normal = decodePngToRgbaSync(r.files[j + '_n.png'])!;
  expect([normal.width, normal.height]).toEqual([192, 192]);
  const edge = 192 * 96 * 4;
  expect([...normal.rgba.subarray(edge - 4, edge + 4)]).toEqual([80, 140, 255, 255, 128, 128, 255, 255]);
  expect(decodePngToRgbaSync(r.files[j + '_s.png'])!.rgba.subarray(edge).some(Boolean)).toBe(false);
  expect(r.report.details.find(d => d.filename === b + '_heightmap.png')).toMatchObject({ status: 'skipped', warning: true });
});
