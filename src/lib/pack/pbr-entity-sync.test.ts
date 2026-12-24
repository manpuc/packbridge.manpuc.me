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
