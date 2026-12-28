import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { convertBuffer } from './convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync, getPngDimensions } from './processors/image';
import type { ConversionOptions } from './types';
import { JAVA_VERSIONS } from './versions';

const root = 'assets/minecraft/';
const tex = root + 'textures/';
type Files = Record<string, Uint8Array>;
const json = (o: unknown) => strToU8(JSON.stringify(o));
const read = (b: Uint8Array) => JSON.parse(strFromU8(b));
function image(w: number, h: number, id: number) {
  const pixels = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) pixels.set([id, i % w, Math.floor(i / w), i % 5 ? 255 : 0], i * 4);
  return encodeRgbaToPngSync(w, h, pixels);
}
const first = image(16, 16, 81);
const second = image(16, 16, 144);
const frame = json({ animation: { frametime: 3 } });

async function run(from: string, to: string, files: Files, options: Partial<ConversionOptions> = {}, reverse = false) {
  const a = JAVA_VERSIONS.find(v => v.id === from);
  const b = JAVA_VERSIONS.find(v => v.id === to);
  from = from.replace(/^BE:/, '');
  to = to.replace(/^BE:/, '');
  const meta: Files = a
    ? { 'pack.mcmeta': json({ pack: { pack_format: a.packFormat, description: 'Reference' } }) }
    : { 'manifest.json': json({ format_version: 2, header: { min_engine_version: from.split('.').map(Number) } }) };
  const entries = Object.entries({ ...meta, ...files });
  const buf = zipSync(Object.fromEntries(reverse ? entries.reverse() : entries)).slice().buffer;
  const { buffer, report } = await convertBuffer(buf, 'reference.zip', {
    direction: a ? b ? 'java-to-java' : 'java-to-bedrock' : b ? 'bedrock-to-java' : 'bedrock-to-bedrock',
    sourceJavaVersionId: a?.id, javaVersionId: b?.id ?? a?.id,
    sourceBedrockVersionId: a ? undefined : from, bedrockVersionId: b ? a ? undefined : from : to,
    enableGuiConversion: false, enableAudioReencode: false, ...options,
  });
  expect(report.errorCount).toBe(0);
  return { out: buffer ? unzipSync(buffer) : {}, report };
}

it.each([
  ['1.12.2', '1.13.0', 'blocks/iron_bars', 'block/iron_bars'],
  ['1.12.2', '1.13.0', 'items/map_filled_markings', 'item/filled_map_markings'],
  ['1.12.2', '1.13.0', 'items/leather_chestplate_overlay', 'item/leather_chestplate_overlay'],
  ['1.12.2', '1.13.0', 'items/spectral_arrow', 'item/spectral_arrow'],
  ['1.12.2', '1.13.0', 'blocks/fern', 'block/fern'],
  ['1.12.2', '1.13.0', 'blocks/cactus_bottom', 'block/cactus_bottom'],
  ['1.12.2', '1.13.0', 'blocks/destroy_stage_4', 'block/destroy_stage_4'],
  ['1.16.2', '1.17.0', 'block/grass_path_top', 'block/dirt_path_top'],
  ['1.19.4', '1.20.0', 'item/pottery_shard_archer', 'item/archer_pottery_sherd'],
  ['1.20.3', '1.20.5', 'item/scute', 'item/turtle_scute'],
  ['1.21.4', '1.21.5', 'block/creaking_heart_top_active', 'block/creaking_heart_top_awake'],
  ['1.21.7', '1.21.9', 'block/chain', 'block/iron_chain'],
  ['1.21.7', '1.21.9', 'item/chain', 'item/iron_chain'],
])('moves the Java color, PBR and animation together at %s ↔ %s for %s', async (a, b, x, y) => {
  for (const [src, dst, left, right] of [[a, b, x, y], [b, a, y, x]]) {
    const input = { [tex + left + '.png']: first, [tex + left + '_n.png']: second, [tex + left + '.png.mcmeta']: frame };
    const { out } = await run(src, dst, input, { enablePbrConversion: true });
    for (const [path, data] of Object.entries(input)) expect(out[path.replace(left, right)], src + ' ' + path).toEqual(data);
  }
});

it('warns when a standard role does not yet exist and never discards a custom texture of the same name', async () => {
  const local = 'assets/paint/textures/item/wooden_spear.png';
  const input = {
    [tex + 'item/chain.png']: first, [tex + 'item/wooden_spear.png']: first, [tex + 'item/wooden_spear_n.png']: second,
    [tex + 'block/cherry_planks.png']: second, [tex + 'block/stone.png']: first, [local]: second,
  };
  const { out, report } = await run('1.21.11', '1.12.2', input, { enablePbrConversion: true });
  expect(out[local]).toEqual(second);
  expect(out[tex + 'blocks/stone.png']).toEqual(first);
  for (const path of ['item/wooden_spear.png', 'item/wooden_spear_n.png', 'block/cherry_planks.png']) {
    expect(report.details.find(d => d.filename === tex + path)).toMatchObject({ status: 'skipped', warning: true });
  }
  const same = await run('1.21.11', '1.21.11', input);
  for (const [path, data] of Object.entries(input)) expect(same.out[path]).toEqual(data);
});

it('chooses the declared source generation once, including its companions, in either ZIP order', async () => {
  for (const reverse of [true, false]) {
    const old = tex + 'items/map_filled_markings', current = tex + 'item/filled_map_markings';
    const inputs = { [old + '.png']: first, [current + '.png']: second, [old + '_n.png']: first, [old + '.png.mcmeta']: frame };
    const { out } = await run('1.21.4', '1.12.2', inputs, {}, reverse);
    expect(out[old + '.png']).toEqual(second);
    expect(out[old + '_n.png']).toBeUndefined();
    expect(out[old + '.png.mcmeta']).toBeUndefined();
  }
});

const block = root + 'models/block/', item = root + 'models/item/';
const states = root + 'blockstates/', items = root + 'items/';
const definition = (model: string) => ({ model: { type: 'minecraft:model', model } });

it.each([['1.12.2', '1.13.0'], ['1.8.0', '26.4.0']])('links blockstates, weighted variants, faces and layers across %s ↔ %s', async (a, b) => {
  const display = { gui: { scale: [0.9, 0.9, 0.9] } };
  for (const upgrade of [true, false]) {
    const folder = upgrade ? 'blocks/' : 'block/';
    const model = upgrade ? 'oak_planks' : 'block/oak_planks';
    const input = {
      [item + 'diamond_sword.json']: json({
        parent: upgrade && a === '1.8.0' ? 'builtin/generated' : 'item/handheld', display,
        textures: { layer0: (upgrade ? 'items/' : 'item/') + 'diamond_sword', layer1: 'custom:block/stone', particle: '#layer0' },
      }),
      [block + 'oak_planks.json']: json({
        parent: 'block/cube_all', textures: { all: 'minecraft:' + folder + (upgrade ? 'planks_oak' : 'oak_planks') },
        elements: [{ faces: { up: { texture: '#all', tintindex: 0 }, down: { texture: folder + 'stone' } } }],
      }),
      [states + 'oak_planks.json']: json({ variants: { [upgrade ? 'normal' : '']: [{ model, y: 90, weight: 3 }] } }),
      [states + 'custom.json']: json({ multipart: [{ when: { up: true }, apply: { model: 'demo:' + model } }] }),
      [tex + folder + (upgrade ? 'planks_oak' : 'oak_planks') + '.png']: first,
      [tex + folder + 'stone.png']: second, [tex + (upgrade ? 'items' : 'item') + '/diamond_sword.png']: first,
      'assets/custom/textures/block/stone.png': first,
    };
    const { out } = await run(upgrade ? a : b, upgrade ? b : a, input);
    const sword = read(out[item + 'diamond_sword.json']), oak = read(out[block + 'oak_planks.json']);
    expect(out[tex + sword.textures.layer0 + '.png']).toEqual(first);
    expect(sword).toMatchObject({ display, textures: { layer1: 'custom:block/stone', particle: '#layer0' } });
    expect(sword.parent).toBe(!upgrade && a === '1.8.0' ? 'builtin/generated' : 'item/handheld');
    expect(out[tex + oak.textures.all.split(':')[1] + '.png']).toEqual(first);
    expect(out[tex + oak.elements[0].faces.down.texture + '.png']).toEqual(second);
    expect(oak.elements[0].faces.up).toEqual({ texture: '#all', tintindex: 0 });
    const dest = upgrade ? 'block/oak_planks' : 'oak_planks';
    expect(read(out[states + 'oak_planks.json']).variants).toEqual({ [upgrade ? '' : 'normal']: [{ model: dest, y: 90, weight: 3 }] });
    expect(read(out[states + 'custom.json']).multipart[0]).toEqual({ when: { up: true }, apply: { model: 'demo:' + dest } });
  }
});

it('distinguishes the grass block, one-high plant and both halves of tall grass', async () => {
  const input = {
    [states + 'grass.json']: json({ variants: { 'snowy=true': { model: 'grass_snowed' } } }),
    [states + 'tall_grass.json']: json({ variants: { normal: { model: 'tall_grass' } } }),
    [states + 'double_grass.json']: json({ variants: { 'half=lower': { model: 'double_grass_bottom' }, 'half=upper': { model: 'double_grass_top' } } }),
    [block + 'tall_grass.json']: json({ parent: 'block/tinted_cross', textures: { cross: 'blocks/tallgrass' } }),
    [tex + 'blocks/tallgrass.png']: first,
  };
  for (const [to, name] of [['1.13.0', 'grass'], ['1.20.3', 'short_grass']]) {
    const { out } = await run('1.12.2', to, input);
    expect(read(out[states + 'grass_block.json']).variants['snowy=true'].model).toBe('block/grass_block_snow');
    expect(read(out[states + name + '.json']).variants[''].model).toBe('block/' + name);
    expect(read(out[block + name + '.json']).textures.cross).toBe('block/' + name);
    expect(out[tex + 'block/' + name + '.png']).toEqual(first);
    const both = read(out[states + 'tall_grass.json']).variants;
    expect(Object.values(both)).toEqual([{ model: 'block/tall_grass_bottom' }, { model: 'block/tall_grass_top' }]);
    const restored = await run(to, '1.12.2', out);
    for (const p of Object.keys(input).filter(p => p.endsWith('.json'))) expect(read(restored.out[p])).toEqual(read(input[p]));
  }
});

it('follows the selected item model and never replaces a dynamic or tinted definition with its first layer', async () => {
  const custom = { parent: 'item/handheld', textures: { layer0: 'item/custom_blade' } };
  const tinted = json({ model: { ...definition('minecraft:block/grass_block').model, tints: [{ type: 'minecraft:grass' }] } });
  const selected = json({ model: { type: 'minecraft:select', cases: [], fallback: definition('minecraft:item/iron_sword').model } });
  const old = await run('1.21.4', '1.12.2', {
    [items + 'diamond_sword.json']: json(definition('minecraft:item/custom_blade')),
    [item + 'custom_blade.json']: json(custom), [tex + 'item/custom_blade.png']: second,
    [items + 'grass_block.json']: tinted, [items + 'iron_sword.json']: selected,
  });
  expect(read(old.out[item + 'diamond_sword.json'])).toEqual({ parent: 'minecraft:item/custom_blade' });
  expect(read(old.out[item + 'custom_blade.json']).textures.layer0).toBe('items/custom_blade');
  expect(old.out[tex + 'items/custom_blade.png']).toEqual(second);
  for (const id of ['iron_sword', 'grass_block']) {
    expect(old.out[item + id + '.json']).toBeUndefined();
    expect(old.report.details.find(d => d.filename === items + id + '.json')?.warning).toBe(true);
  }
  expect(old.out[items + 'iron_sword.json']).toEqual(selected);
  const modern = await run('1.21.2', '1.21.4', {
    [item + 'stone.json']: json({ parent: 'block/local' }), [block + 'local.json']: json({ textures: { particle: 'block/stone' } }),
    [item + 'leather_chestplate.json']: json(custom),
  });
  expect(read(modern.out[items + 'stone.json'])).toEqual(definition('minecraft:item/stone'));
  expect(modern.out[items + 'leather_chestplate.json']).toBeUndefined();
});

it('renames the chain together across an item selector, model hierarchy and textures, without rewriting custom namespaces', async () => {
  const graph = {
    [items + 'chain.json']: json(definition('minecraft:item/chain')),
    [item + 'chain.json']: json({ parent: 'item/generated', textures: { layer0: 'item/chain' } }),
    [states + 'chain.json']: json({ variants: { 'axis=y': { model: 'minecraft:block/chain' } } }),
    [tex + 'item/chain.png']: first, [tex + 'block/chain.png']: second,
    'assets/demo/models/block/chain.json': json({ parent: 'demo:block/chain', textures: { custom: 'demo:item/chain', surface: 'minecraft:block/chain' } }),
  };
  const { out } = await run('1.21.7', '1.21.9', graph);
  expect(read(out[items + 'iron_chain.json'])).toEqual(definition('minecraft:item/iron_chain'));
  expect(read(out[item + 'iron_chain.json']).textures.layer0).toBe('item/iron_chain');
  expect(read(out[states + 'iron_chain.json']).variants['axis=y'].model).toBe('minecraft:block/iron_chain');
  expect(read(out['assets/demo/models/block/chain.json'])).toEqual({ parent: 'demo:block/chain', textures: { custom: 'demo:item/chain', surface: 'minecraft:block/iron_chain' } });
  const same = await run('1.21.7', '1.21.7', graph);
  for (const [p, bytes] of Object.entries(graph)) expect(same.out[p]).toEqual(bytes);
});

it('binds a single sprite alias to its real color before the atlas format and keeps referenced custom colors', async () => {
  const result = await run('1.21.11', '1.12.2', {
    [root + 'atlases/blocks.json']: json({ sources: [{ type: 'minecraft:single', resource: 'minecraft:block/cherry_planks', sprite: 'minecraft:block/panel' }] }),
    [block + 'stone.json']: json({ parent: 'block/cube_all', textures: { all: 'minecraft:block/panel' } }),
    [tex + 'block/cherry_planks.png']: second,
  });
  const ref = read(result.out[block + 'stone.json']).textures.all;
  expect(ref).toBe('minecraft:blocks/cherry_planks');
  expect(result.out[tex + ref.split(':')[1] + '.png']).toEqual(second);
  expect(result.report.details.find(d => d.filename.includes('atlases/'))?.warning).toBe(true);
});

it('uses the selected layer before planning textures, models and companions, independently of ZIP order', async () => {
  const stone = tex + 'block/stone.png';
  const meta = json({
    pack: { pack_format: 18, supported_formats: [18, 22], description: 'Layers' },
    overlays: { entries: [
      { formats: [18, 22], directory: 'shared' }, { formats: { min_inclusive: 18, max_inclusive: 18 }, directory: 'v18' },
      { formats: 22, directory: 'v22' },
    ] },
  });
  const files = {
    'pack.mcmeta': meta, [stone]: first, [stone + '.mcmeta']: frame, [tex + 'block/stone_n.png']: first,
    ['shared/' + stone]: first, ['v18/' + stone]: second, ['v22/' + stone]: first,
    ['v18/' + block + 'stone.json']: json({ textures: { all: 'block/stone' } }),
    ['v18/' + tex + 'item/diamond_sword.png']: first,
  };
  for (const reverse of [true, false]) {
    const modern = await run('1.20.2', '1.20.3', files, {}, reverse);
    expect(read(modern.out['pack.mcmeta']).overlays).toEqual(read(meta).overlays);
    for (const path of [stone, 'v18/' + stone, 'v22/' + stone]) expect(modern.out[path]).toEqual(files[path]);
    for (const to of ['1.12.2', '26.4.0', '1.26.70']) {
      const { out, report } = await run('1.20.2', to, files, {}, reverse);
      const stem = to === '1.26.70' ? 'textures/blocks/stone' : tex + (to === '1.12.2' ? 'blocks/' : 'block/') + 'stone';
      expect(out[stem + '.png']).toEqual(second);
      if (to !== '1.26.70') {
        expect(out[stem + '.png.mcmeta']).toEqual(frame);
        expect(out[stem + '_n.png']).toEqual(first);
      }
      expect(Object.keys(out).some(p => /^(shared|v18|v22)\//.test(p))).toBe(false);
      expect(report.details.find(d => d.filename === 'v18/' + stone)).toMatchObject({ status: 'converted', outputPath: stem + '.png' });
      expect(report.details.find(d => d.filename === stone)).toMatchObject({ status: 'skipped', warning: true });
      if (to !== '1.26.70') {
        expect(read(out['pack.mcmeta']).overlays).toBeUndefined();
        expect(out[tex + read(out[block + 'stone.json']).textures.all + '.png']).toEqual(second);
        expect(out[tex + (to === '1.12.2' ? 'items' : 'item') + '/diamond_sword.png']).toEqual(first);
      }
    }
    const other = await run('1.20.3', '1.26.70', files, {}, reverse);
    expect(other.out['textures/blocks/stone.png']).toEqual(first);
    expect(other.report.details.find(d => d.filename === 'v22/' + stone)?.status).toBe('converted');
  }
});

it('honors modern overlay minor bounds and ignores a directory that is not a declared layer', async () => {
  const stone = tex + 'block/stone.png';
  const { out } = await run('26.3.0', '1.13.0', {
    'pack.mcmeta': json({ pack: { min_format: 97, max_format: [97, 1] }, overlays: { entries: [
      { min_format: [97, 1], max_format: 97, directory: 'minor1' },
      { min_format: [97, 0], max_format: [97, 0], directory: 'minor0' },
    ] } }),
    ['minor1/' + stone]: second, ['minor0/' + stone]: first, ['demo/' + stone]: first,
  });
  expect(out[stone]).toEqual(second);
  expect(out['demo/' + stone]).toEqual(first);
});

const blocks = 'textures/blocks/', icons = 'textures/items/';
const terrain = 'textures/terrain_texture.json', catalog = 'textures/item_texture.json';
const data = (texture_data: Record<string, unknown>) => json({ texture_data });

it.each([
  ['1.12.0', 5, 'stone'], ['BE:1.18.0', 6, 'stone'], ['BE:1.21.0', 6, 'stone'], ['1.21.50', 6, 'flattened_stone'], ['1.26.70', 7, 'flattened_stone'],
] as const)('resolves explicit Bedrock slots from %s in both orders with distinct animation and normal data', async (src, count, tile) => {
  const names = (stem: string) => Array.from({ length: count }, (_, i) => icons + stem + i);
  const stratum = blocks + 'panel';
  const input = {
    [terrain]: data({ [tile]: { textures: stratum } }),
    [stratum + '.png']: image(16, 32, 84), [stratum + '_normal.png']: image(16, 32, 143),
    [blocks + 'stone.png']: first, [blocks + 'stone_normal.png']: image(16, 32, 229),
    'textures/flipbook_textures.json': json([
      { atlas_tile: tile, flipbook_texture: blocks + 'stone', ticks_per_frame: 8 },
      { atlas_tile: tile, flipbook_texture: stratum, ticks_per_frame: 3 },
    ]),
    [icons + 'blade4.png']: first, [icons + 'head2.png']: second,
    [catalog]: data({ sword: { textures: names('blade') }, helmet: { textures: names('head') } }),
  };
  for (const reverse of [true, false]) for (const pbr of [false, true]) {
    const { out, report } = await run(src, '1.12.2', input, { enablePbrConversion: pbr }, reverse);
    expect(out[tex + 'blocks/stone.png']).toEqual(input[stratum + '.png']);
    expect(out[tex + 'blocks/panel.png']).toBeUndefined();
    expect(out[tex + 'items/diamond_sword.png']).toEqual(first);
    expect(out[tex + 'items/iron_helmet.png']).toEqual(second);
    expect(read(out[tex + 'blocks/stone.png.mcmeta']).animation.frametime).toBe(3);
    expect(!!out[tex + 'blocks/stone_n.png']).toBe(pbr);
    expect(out[tex + 'blocks/panel_n.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === blocks + 'stone.png')).toMatchObject({ status: 'skipped', warning: true });
    expect(report.details.filter(d => d.status === 'converted' && d.outputPath === tex + 'blocks/stone_n.png')).toHaveLength(pbr ? 1 : 0);
  }
});

it('respects blocks.json, texture_set references and PNG/TGA priority for a selected nonstandard tile', async () => {
  const alias = blocks + 'carved';
  const tga = encodeRgbaToTgaSync(16, 16, new Uint8Array(16 * 16 * 4).fill(180));
  for (const reverse of [false, true]) {
    const { out } = await run('1.26.70', '26.4.0', {
      'blocks.json': json({ stone: { textures: 'panel' } }),
      [terrain]: data({ panel: { textures: { path: alias } }, flattened_stone: { textures: blocks + 'stone' } }),
      [alias + '.png']: first, [alias + '.tga']: tga, [blocks + 'stone.png']: second,
      [alias + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'carved', normal: 'lining' } }),
      [blocks + 'lining.png']: second,
    }, { enablePbrConversion: true }, reverse);
    expect(out[tex + 'block/stone.png']).toEqual(first);
    expect(out[tex + 'block/stone_n.png']).toBeDefined();
    expect(out[tex + 'block/carved_n.png']).toBeUndefined();
  }
});

it('keeps array roles, correct animation indices and unrelated materials when emitting Bedrock atlases', async () => {
  for (const [version, stoneKey, count] of [['1.12.0', 'stone', 5], ['1.26.70', 'flattened_stone', 7]] as const) {
    const { out } = await run('26.4.0', version, {
      [tex + 'block/stone.png']: first, [tex + 'block/granite.png']: image(16, 32, 51),
      [tex + 'block/granite.png.mcmeta']: frame,
      [tex + 'block/rose_bush_top.png']: first, [tex + 'block/rose_bush_bottom.png']: second,
      [tex + 'item/diamond_sword.png']: first, [tex + 'item/iron_helmet.png']: first,
    });
    const t = read(out[terrain]).texture_data, i = read(out[catalog]).texture_data;
    const animation = read(out['textures/flipbook_textures.json'])[0];
    expect(i.sword.textures).toHaveLength(count);
    expect(out[i.sword.textures[4] + '.png']).toEqual(first);
    expect(i.helmet).toBeUndefined(); // Let vanilla address all armor slots.
    expect(out[i.iron_helmet.textures + '.png']).toEqual(first);
    const flat = version !== '1.12.0';
    expect(t[stoneKey].textures).toHaveLength(flat ? (blocks + 'stone').length : 7);
    expect(animation.atlas_tile).toBe(flat ? 'granite' : 'stone');
    expect(animation.atlas_index).toBe(flat ? undefined : 1);
    const slot = t[animation.atlas_tile].textures;
    expect(flat ? slot : slot[animation.atlas_index]).toBe(animation.flipbook_texture);
    for (const side of ['top', 'bottom']) {
      const ref = t[(flat ? 'rose_bush_' : 'double_plant_') + side].textures;
      expect(out[(flat ? ref : ref[4]) + '.png']).toEqual(side === 'top' ? first : second);
    }
  }
});

it('migrates Bedrock slots between releases, keeping the custom file and the untouched array entries', async () => {
  const path = blocks + 'my_rock';
  const files = { [terrain]: data({ flattened_stone: { textures: path }, demo: { textures: blocks + 'extra' } }),
    [path + '.png']: first, [blocks + 'extra.png']: second };
  const older = await run('1.26.70', 'BE:1.18.0', files);
  const rocks = read(older.out[terrain]).texture_data;
  expect(rocks.stone.textures[0]).toBe(path);
  expect(rocks.stone.textures[1]).toBe(blocks + 'stone_granite');
  expect(rocks.demo.textures).toBe(blocks + 'extra');
  expect(older.out[path + '.png']).toEqual(first);
  const newer = await run('BE:1.18.0', '1.26.70', {
    [terrain]: data({ stone: rocks.stone }), [path + '.png']: first,
  });
  expect(read(newer.out[terrain]).texture_data.flattened_stone.textures).toBe(path);
  const same = await run('1.26.70', '1.26.70', files);
  for (const [p, bytes] of Object.entries(files)) expect(same.out[p]).toEqual(bytes);
});

it('does not claim standard roles absent in the target edition, including companions and same-edition Bedrock', async () => {
  for (const from of ['1.26.70', '26.4.0']) for (const to of ['1.12.0', '1.12.2']) {
    const java = from === '26.4.0';
    const unavailable = [(java ? tex + 'block/' : blocks) + 'cherry_planks.png',
      (java ? tex + 'item/' : icons) + 'copper_sword.png', java ? tex + 'item/wooden_spear.png' : icons + 'spear/wood_spear.png'];
    const input = { [(java ? tex + 'block/' : blocks) + 'stone.png']: first, ...Object.fromEntries(unavailable.map(p => [p, second])) };
    const { report } = await run(from, to, input);
    for (const path of unavailable) expect(report.details.find(d => d.filename === path), from + ' / ' + to + ' / ' + path)
      .toMatchObject({ status: 'skipped', warning: true });
  }
});

it.each(['1.12.2', '1.21.4', '26.4.0'])('follows a static Java model chain from %s, independently of geometry export', async from => {
  const old = from === '1.12.2';
  const blade = 'assets/demo/textures/item/blade';
  const rock = tex + (old ? 'blocks/' : 'block/') + 'panel';
  const custom = {
    [item + 'diamond_sword.json']: json({ parent: 'item/unused' }),
    [item + 'blade.json']: json({ parent: 'demo:item/base', textures: { paint: 'demo:item/blade' } }),
    'assets/demo/models/item/base.json': json({ parent: 'minecraft:item/handheld', textures: { layer0: '#paint' } }),
    [states + 'stone.json']: json({ variants: { [old ? 'normal' : '']: { model: old ? 'painted' : 'minecraft:block/painted' } } }),
    [block + 'painted.json']: json({ parent: 'block/cube_all', textures: { all: old ? 'blocks/panel' : 'block/panel' } }),
    [rock + '.png']: image(16, 32, 86), [rock + '.png.mcmeta']: frame,
    [blade + '.png']: first, [blade + '_n.png']: second,
    [tex + (old ? 'items/' : 'item/') + 'diamond_sword.png']: second,
  };
  if (old) custom[item + 'diamond_sword.json'] = json({ parent: 'item/blade' });
  else custom[items + 'diamond_sword.json'] = json(definition('minecraft:item/blade'));
  for (const reverse of [true, false]) for (const on of [true, false]) {
    const { out, report } = await run(from, '1.26.70', custom, { enableModelConversion: on, enablePbrConversion: true }, reverse);
    const sword = read(out[catalog]).texture_data.sword.textures[4];
    expect(out[sword + '.png']).toEqual(first);
    expect(out[sword + '.texture_set.json']).toBeDefined();
    expect(out[blocks + 'stone.png']).toEqual(custom[rock + '.png']);
    expect(read(out['textures/flipbook_textures.json'])[0]).toMatchObject({ atlas_tile: 'flattened_stone', ticks_per_frame: 3 });
    expect(report.details.find(d => d.filename === blade + '.png')?.outputPath).toBe(sword + '.png');
  }
});

it('does not guess a Bedrock item for multi-layered, missing, shared or cyclic custom model bindings', async () => {
  for (const mode of ['layers', 'missing', 'cycle', 'shared']) {
    const source: Files = { [tex + 'item/art.png']: first, [tex + 'block/stone.png']: second };
    const model = { parent: 'item/handheld', textures: { layer0: mode === 'missing' ? 'item/missing' : 'item/art' } };
    source[item + 'diamond_sword.json'] = json(mode === 'layers' ? { ...model, textures: { ...model.textures, layer1: 'item/other' } }
      : mode === 'cycle' ? { parent: 'item/diamond_sword' } : model);
    if (mode === 'shared') source[item + 'iron_sword.json'] = json(model);
    const { out, report } = await run('1.21.2', '1.26.70', source);
    expect(out[icons + 'diamond_sword.png']).toBeUndefined();
    expect(out[icons + 'art.png']).toEqual(first);
    expect(report.details.find(d => d.filename === item + 'diamond_sword.json')?.warning).toBe(true);
  }
});

it('preserves non-mipmapped custom rectangles and their material resolution without guessing square frames', async () => {
  for (const [w, h] of [[17, 19], [19, 38], [60, 31]]) {
    const original = image(w, h, 24);
    const { out, report } = await run('1.26.70', '26.4.0', {
      [blocks + 'custom.png']: original, [blocks + 'custom_mer.png']: image(w, h, 151),
    }, { enablePbrConversion: true });
    expect(out[tex + 'block/custom.png']).toEqual(original);
    expect(getPngDimensions(out[tex + 'block/custom_s.png'])).toEqual({ width: w, height: h });
    expect(report.details.find(d => d.filename === blocks + 'custom.png')?.warning).toBe(true);
  }
});

it('splits and merges unambiguous sprite sources at Java 1.21.11 and warns on mixed item models', async () => {
  const ba = root + 'atlases/blocks.json', ia = root + 'atlases/items.json';
  const tile = { type: 'single', resource: 'minecraft:block/surface' };
  const icon = { type: 'minecraft:single', resource: 'demo:item/edge', sprite: 'minecraft:item/edge' };
  const dir = { type: 'directory', source: 'extras', prefix: 'item/custom/' };
  const input = {
    [ba]: json({ sources: [tile, icon, dir] }),
    [item + 'diamond_sword.json']: json({ textures: { layer0: 'item/edge', layer1: 'block/surface' } }),
    [tex + 'block/surface.png']: first, 'assets/demo/textures/item/edge.png': second,
  };
  const split = await run('1.21.9', '1.21.11', input);
  expect(read(split.out[ia]).sources).toEqual([icon, dir]);
  expect(read(split.out[ba]).sources).toEqual([tile]);
  expect(split.report.details.find(d => d.filename === item + 'diamond_sword.json')?.warning).toBe(true);
  const merge = await run('1.21.11', '1.21.9', split.out);
  expect(read(merge.out[ba]).sources).toEqual([tile, icon, dir]);
  const preAtlas = await run('1.19.3', '1.19.0', {
    [ba]: json({ sources: [dir] }), [item + 'paper.json']: json({ textures: { layer0: 'item/custom/paper' } }),
    [tex + 'extras/paper.png']: first,
  });
  expect(read(preAtlas.out[item + 'paper.json']).textures.layer0).toBe('extras/paper');
});

it('keeps independent lower overlay files when a higher layer only replaces the color', async () => {
  const path = tex + 'block/granite.png';
  const { out, report } = await run('1.20.2', '1.12.2', {
    'pack.mcmeta': json({ pack: { pack_format: 18 }, overlays: { entries: [{ directory: 'active', formats: 18 }] } }),
    [path]: image(16, 32, 4), [path + '.mcmeta']: frame,
    ['active/' + path]: image(16, 32, 66),
  });
  expect(out[tex + 'blocks/stone_granite.png.mcmeta']).toEqual(frame);
  expect(report.details.find(d => d.filename === path + '.mcmeta')?.status).toBe('converted');
});

it('extends or truncates only standard indexed sets and updates the animated terrain tile across Bedrock versions', async () => {
  const sword = ['wood', 'stone', 'iron', 'gold', 'diamond'].map(x => icons + x + '_sword');
  sword[4] = icons + 'ruby';
  const source = {
    [catalog]: data({ sword: { textures: sword } }), [icons + 'ruby.png']: second,
    [terrain]: data({ stone: { textures: [blocks + 'spark'] } }), [blocks + 'spark.png']: image(16, 32, 55),
    'textures/flipbook_textures.json': json([{ atlas_tile: 'stone', atlas_index: 0, flipbook_texture: blocks + 'spark', ticks_per_frame: 6 }]),
  };
  const next = await run('1.12.0', '1.26.70', source);
  expect(read(next.out[catalog]).texture_data.sword.textures).toEqual([...sword, icons + 'netherite_sword', icons + 'copper_sword']);
  expect(read(next.out[terrain]).texture_data.flattened_stone.textures).toBe(blocks + 'spark');
  const book = read(next.out['textures/flipbook_textures.json']);
  expect(book).toEqual([{ atlas_tile: 'flattened_stone', flipbook_texture: blocks + 'spark', ticks_per_frame: 6 }]);
  const old = await run('1.26.70', '1.12.0', next.out);
  expect(read(old.out[catalog]).texture_data.sword.textures).toEqual(sword);
  expect(read(old.out['textures/flipbook_textures.json'])).toEqual(read(source['textures/flipbook_textures.json']));
});

it('binds canonical and renamed stone slots without changing the source array during iteration', async () => {
  const frames = 'textures/flipbook_textures.json';
  const from = '1.12.0', to = '1.26.70';
  const x = blocks + 'stone_granite', y = blocks + 'daub';
  const aliases = [blocks + 'stone', x, y];
  const input = {
    'blocks.json': json({ stone: { textures: 'stone', sound: 'stone' } }),
    [terrain]: data({ stone: { textures: aliases } }),
    [x + '.png']: image(16, 32, 24), [y + '.png']: image(16, 32, 31),
    [frames]: json([x, y].map((path, i) => ({
      atlas_tile: 'stone', atlas_index: i + 1, flipbook_texture: path, ticks_per_frame: i + 4,
    }))),
  };
  for (const reverse of [true, false]) {
    const { out } = await run(from, to, input, {}, reverse);
    expect(read(out['blocks.json']).stone).toEqual({ textures: 'flattened_stone', sound: 'stone' });
    const table = read(out[terrain]).texture_data;
    expect(table.stone.textures).toEqual(aliases);
    for (const [i, key] of ['granite', 'polished_granite'].entries()) {
      const entry = read(out[frames])[i];
      expect(entry).toEqual({ atlas_tile: key, flipbook_texture: aliases[i + 1], ticks_per_frame: i + 4 });
      expect(table[key].textures).toBe(entry.flipbook_texture);
      expect(out[entry.flipbook_texture + '.png']).toEqual(input[aliases[i + 1] + '.png']);
    }
    const back = await run(to, from, out, {}, reverse);
    expect(read(back.out[frames])).toEqual(read(input[frames]));
    const strip = await run(from, to, { [frames]: json([read(input[frames])[0]]), [x + '.png']: first });
    expect(read(strip.out[frames])[0].atlas_tile).toBe('granite');
  }
});

it('does not redirect a source animation over an explicit conflicting target tile', async () => {
  const frames = 'textures/flipbook_textures.json';
  const old = blocks + 'old', fresh = blocks + 'new';
  const input = {
    [terrain]: data({ stone: { textures: [old] }, flattened_stone: { textures: fresh } }),
    [old + '.png']: image(16, 32, 119), [fresh + '.png']: image(16, 32, 214),
    [frames]: json([{ atlas_tile: 'stone', flipbook_texture: old, ticks_per_frame: 3 }]),
  };
  const { out, report } = await run('1.12.0', '1.26.70', input);
  expect(read(out[terrain]).texture_data.flattened_stone.textures).toBe(fresh);
  expect(read(out[frames])[0].atlas_tile).toBe('stone');
  expect(report.details.find(d => d.filename === terrain)?.warning).toBe(true);
});

it('keeps a supplied pre-1.13 grass template separate from the one-high grass plant', async () => {
  const grassTemplate = { parent: 'block/block', elements: [{ faces: { up: { texture: '#top', tintindex: 0 } } }] };
  const input = {
    [block + 'grass.json']: json(grassTemplate),
    [block + 'grass_normal.json']: json({ parent: 'minecraft:block/grass', textures: { top: 'blocks/grass_top' } }),
    [block + 'tall_grass.json']: json({ parent: 'block/tinted_cross', textures: { cross: 'blocks/tallgrass' } }),
    [states + 'grass.json']: json({ variants: { 'snowy=false': { model: 'grass_normal' } } }),
    [tex + 'blocks/grass_top.png']: first, [tex + 'blocks/tallgrass.png']: second,
  };
  for (const to of ['1.13.0', '1.20.3']) for (const reverse of [false, true]) {
    const { out } = await run('1.12.2', to, input, {}, reverse);
    const parent = read(out[block + 'grass_block.json']).parent;
    expect(parent).not.toBe('minecraft:block/grass');
    expect(read(out[root + 'models/' + parent.split(':')[1] + '.json'])).toEqual(grassTemplate);
    const plant = to === '1.13.0' ? 'grass' : 'short_grass';
    expect(read(out[block + plant + '.json']).textures.cross).toBe('block/' + plant);
    expect(out[tex + 'block/' + plant + '.png']).toEqual(second);
    expect(out[tex + 'block/grass_block_top.png']).toEqual(first);
  }
});

it('moves item IDs independently from sprite names across the shared Java format 4', async () => {
  const roles = [
    ['dye_red', 'dye_powder_red', 'rose_red', 'red_dye'],
    ['dye_green', 'dye_powder_green', 'cactus_green', 'green_dye'],
    ['dye_yellow', 'dye_powder_yellow', 'dandelion_yellow', 'yellow_dye'],
    ['sign', 'sign', 'sign', 'oak_sign'],
  ];
  const versions = ['1.12.2', '1.13.0', '1.14.0'];
  for (const [a, from] of versions.entries()) for (const [b, to] of versions.entries()) {
    const path = (which: number, r: string[]) => (which ? 'item/' : 'items/') + r[which + 1];
    const files: Files = {};
    for (const row of roles) {
      files[item + row[a ? a + 1 : 0] + '.json'] = json({ parent: 'item/generated', textures: { layer0: path(a, row) } });
      files[tex + path(a, row) + '.png'] = first;
    }
    const { out } = await run(from, to, files);
    for (const row of roles) {
      const key = item + row[b ? b + 1 : 0] + '.json';
      expect(out[key], from + ' -> ' + to + ' ' + key).toBeDefined();
      expect(read(out[key]).textures.layer0).toBe(path(b, row));
      expect(out[tex + path(b, row) + '.png']).toEqual(first);
    }
  }
});

it('binds the old smooth slab by its role instead of using the new plain stone slab', async () => {
  const input = {
    [states + 'stone_slab.json']: json({ variants: { 'half=bottom': { model: 'half_slab_stone' }, 'half=top': { model: 'upper_slab_stone' } } }),
    [block + 'half_slab_stone.json']: json({ parent: 'block/half_slab', textures: { side: 'blocks/stone_slab_side' } }),
    [block + 'upper_slab_stone.json']: json({ parent: 'block/upper_slab', textures: { side: 'blocks/stone_slab_side' } }),
    [item + 'stone_slab.json']: json({ parent: 'block/half_slab_stone' }),
    [tex + 'blocks/stone_slab_side.png']: first,
  };
  const v13 = await run('1.12.2', '1.13.0', input);
  const v14 = await run('1.13.0', '1.14.0', v13.out);
  const v13again = await run('1.14.0', '1.13.0', {
    ...v14.out, [block + 'stone_slab.json']: json({ parent: 'block/slab', textures: { side: 'block/stone' } }),
  });
  for (const [name, out] of [['stone_slab', v13.out], ['smooth_stone_slab', v14.out], ['stone_slab', v13again.out]] as const) {
    const variants = read(out[states + name + '.json']).variants;
    expect(variants).toEqual({
      'type=bottom': { model: 'block/' + name }, 'type=top': { model: 'block/' + name + '_top' },
      'type=double': { model: 'block/' + name + '_double' },
    });
    expect(read(out[item + name + '.json']).parent).toBe('block/' + name);
    const model = read(out[block + name + '.json']);
    expect(model.parent).toBe('block/slab');
    expect(out[tex + model.textures.side + '.png']).toEqual(first);
  }
  const back = await run('1.14.0', '1.12.2', v14.out);
  for (const p of Object.keys(input).filter(p => p.endsWith('.json'))) expect(read(back.out[p])).toEqual(read(input[p]));
  expect(read(back.out[states + 'stone_double_slab.json']).variants.normal.model).toBe('double_stone');
});

it('does not count a new vanilla selector, its own model or its companions as support for an older Java target', async () => {
  const files: Files = {
    [items + 'wooden_spear.json']: json(definition('minecraft:item/wooden_spear')),
    [item + 'wooden_spear.json']: json({ parent: 'item/generated', textures: { layer0: 'item/wooden_spear' } }),
    [item + 'wooden_spear_in_hand.json']: json({ textures: { layer0: 'item/wooden_spear_in_hand' } }),
    [tex + 'item/wooden_spear.png']: first, [tex + 'item/wooden_spear_in_hand.png']: second,
    [tex + 'item/wooden_spear_n.png']: second, [tex + 'item/wooden_spear.png.mcmeta']: frame,
    [block + 'cherry_planks.json']: json({ parent: 'block/cube_all', textures: { all: 'block/cherry_planks' } }),
    [tex + 'block/cherry_planks.png']: first,
    [states + 'dried_ghast.json']: json({ variants: { 'hydration=0': { model: 'block/dried_ghast_hydration_0' } } }),
    [block + 'dried_ghast_hydration_0.json']: json({ textures: { north: 'block/dried_ghast_hydration_0_north' } }),
    [tex + 'block/dried_ghast_hydration_0_north.png']: second,
  };
  for (const reverse of [true, false]) {
    const { out, report } = await run('26.4.0', '1.12.2', files, {}, reverse);
    expect(report.convertedCount).toBe(0);
    expect(report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
    for (const name of Object.keys(files)) {
      expect(out[name]).toBeUndefined();
      expect(report.details.find(v => v.filename === name)).toMatchObject({ status: 'skipped', warning: true });
    }
    const override = await run('26.4.0', '1.12.2', {
      ...files, [item + 'diamond_sword.json']: json({ parent: 'minecraft:item/wooden_spear' }),
      [block + 'stone.json']: json({ textures: { all: 'block/cherry_planks' } }),
    }, {}, reverse);
    expect(read(override.out[item + 'wooden_spear.json']).textures.layer0).toBe('items/wooden_spear');
    expect(override.out[tex + 'items/wooden_spear.png']).toEqual(first);
    expect(override.out[tex + 'blocks/cherry_planks.png']).toEqual(first);
    const current = await run('26.4.0', '1.21.11', files);
    for (const name of Object.keys(files)) expect(current.out[name], name).toEqual(files[name]);
  }
});

it('flags fallback names absent in sampled target textures, retaining the bytes for custom references', async () => {
  for (const [from, to, src, dest] of [
    ['26.4.0', '1.12.0', tex + 'block/bamboo_fence_gate_particle.png', blocks + 'bamboo_fence_gate_particle.png'],
    ['1.26.70', '1.12.2', blocks + 'beehive_top.png', tex + 'blocks/beehive_top.png'],
  ]) {
    const { out, report } = await run(from, to, { [src]: first });
    expect(out[dest]).toEqual(first);
    expect(report.details.find(d => d.filename === src)).toMatchObject({ status: 'converted', warning: true });
  }
});

it('filters unavailable Bedrock atlas roles with their flipbooks and texture sets, but keeps a shared dependency', async () => {
  const blade = icons + 'copper_sword', cherry = blocks + 'cherry_planks', frames = 'textures/flipbook_textures.json';
  const spear = icons + 'spear/wood_spear';
  const maps = (name: string) => ({
    [name + '.png']: first, [name + '_normal.png']: second,
    [name + '.texture_set.json']: json({ 'minecraft:texture_set': { color: name.split('/').pop(), normal: name.split('/').pop() + '_normal' } }),
  });
  const input: Files = {
    ...maps(blade), ...maps(cherry), ...maps(spear),
    [terrain]: data({ cherry_planks: { textures: cherry } }),
    [catalog]: data({ wood_spear: { textures: spear } }),
    [frames]: json([{ atlas_tile: 'cherry_planks', flipbook_texture: cherry, ticks_per_frame: 4 }]),
  };
  for (const reverse of [true, false]) {
    const old = await run('1.26.70', '1.12.0', input, {}, reverse);
    expect(old.report.convertedCount).toBe(0);
    expect(old.report.zeroConversionReason).toBe('UNSUPPORTED_TARGET');
    const shared = await run('1.26.70', '1.12.0', {
      ...input, [terrain]: data({ cherry_planks: { textures: cherry }, flattened_stone: { textures: cherry } }),
    }, {}, reverse);
    for (const [name, bytes] of Object.entries(maps(cherry))) expect(shared.out[name]).toEqual(bytes);
    expect(read(shared.out[terrain]).texture_data.stone.textures[0]).toBe(cherry);
    expect(read(shared.out[terrain]).texture_data.cherry_planks).toBeUndefined();
    expect(shared.out[frames]).toBeUndefined();
    expect(shared.report.details.find(d => d.filename === terrain)?.warning).toBe(true);
    const unknown = await run('1.26.70', 'BE:1.17.0', input, {}, reverse);
    for (const name of [catalog, terrain]) {
      expect(unknown.out[name]).toEqual(input[name]);
      expect(unknown.report.details.find(d => d.filename === name)?.warning).toBe(true);
    }
  }
});

it('keeps turtle and armadillo scutes distinct even when a nearest mapping aliases both to scute', async () => {
  const turtle = icons + 'turtle_shell_piece', other = icons + 'armadillo_scute';
  for (const [v, role] of [['1.13.0', 'scute'], ['1.20.3', 'scute'], ['1.20.5', 'turtle_scute'], ['26.4.0', 'turtle_scute']]) {
    const path = tex + 'item/' + role;
    for (const reverse of [true, false]) {
      const { out, report } = await run('1.26.70', v, {
        [turtle + '.png']: first, [other + '.png']: second, [turtle + '_normal.png']: second,
      }, { enablePbrConversion: true }, reverse);
      expect(out[path + '.png']).toEqual(first);
      expect(out[path + '_n.png']).toBeDefined();
      if (role === 'scute') expect(report.details.find(r => r.filename === other + '.png')).toMatchObject({ status: 'skipped', warning: true });
      else expect(out[tex + 'item/armadillo_scute.png']).toEqual(second);
      for (const to of ['1.12.0', '1.26.70']) {
        const be = await run(v, to, { [path + '.png']: first, [path + '_n.png']: second }, { enablePbrConversion: true }, reverse);
        expect(be.out[turtle + '.png']).toEqual(first);
        if (to === '1.12.0') {
          expect(be.out[turtle + '.texture_set.json']).toBeUndefined();
          expect(be.out['packbridge-originals/' + path + '_n.png']).toEqual(second);
        } else expect(be.out[turtle + '.texture_set.json']).toBeDefined();
        expect(read(be.out[catalog]).texture_data.turtle_shell_piece.textures).toBe(turtle);
        expect(be.out[other + '.png']).toBeUndefined();
      }
    }
  }
});

it('keeps the creaking heart face, animation and actual active index together across both Bedrock layouts', async () => {
  const book = 'textures/flipbook_textures.json';
  const source = tex + 'block/creaking_heart', target = blocks + 'creaking_heart';
  for (const v of ['1.21.4', '1.21.5']) for (const [to, index] of [['1.21.50', 1], ['1.26.70', 2]] as const) {
    const active = v === '1.21.4' ? '_active' : '_awake';
    const path = source + active + '.png', color = image(16, 32, 44);
    const input = {
      [path]: color, [path + '.mcmeta']: frame, [source + '_top' + active + '.png']: second,
      [source + '.png']: first, [source + '_top.png']: first,
    };
    const { out } = await run(v, to, input);
    const terrainData = read(out[terrain]).texture_data;
    for (const side of ['side', 'top']) {
      const slot = terrainData['creaking_heart_' + side].textures;
      expect(slot[index]).toBe(target + '_' + side + '_active');
      expect(out[slot[index] + '.png']).toEqual(side === 'side' ? color : second);
    }
    expect(read(out[book])[0]).toMatchObject({ atlas_tile: 'creaking_heart_side', atlas_index: index, ticks_per_frame: 3 });
    const opposite = index === 1 ? '1.26.70' : '1.21.50';
    const other = await run(to, opposite, out);
    const converted = read(other.out[book])[0];
    expect(converted.atlas_index).toBe(3 - index);
    expect(read(other.out[terrain]).texture_data[converted.atlas_tile].textures[3 - index]).toBe(converted.flipbook_texture);
    const restored = await run(opposite, v, other.out);
    for (const path of Object.keys(input).filter(p => p.endsWith('.png'))) expect(restored.out[path]).toEqual(input[path]);
    expect(read(restored.out[path + '.mcmeta']).animation.frametime).toBe(3);
  }
});

it('moves creaking heart variant keys and horizontal models, without equating dormant with awake', async () => {
  const state = states + 'creaking_heart.json', old = 'creaking_heart_active_horizontal', next = 'creaking_heart_awake_horizontal';
  const active = { model: 'minecraft:block/' + old, x: 90, y: 90 };
  for (const from of ['1.21.2', '1.21.4']) {
    const key = from === '1.21.2' ? 'axis=x,creaking=active' : 'active=true,axis=x';
    const input = {
      [state]: json({ variants: { [key]: active } }), [tex + 'block/creaking_heart_active.png']: first,
      [block + old + '.json']: json({ parent: 'block/cube_column_horizontal', textures: { side: 'block/creaking_heart_active' } }),
    };
    const { out } = await run(from, '1.21.5', input);
    expect(read(out[state]).variants['axis=x,creaking_heart_state=awake']).toEqual({ ...active, model: 'minecraft:block/' + next });
    expect(read(out[block + next + '.json']).textures.side).toBe('block/creaking_heart_awake');
    const back = await run('1.21.5', from, out);
    expect(read(back.out[state]).variants[key]).toEqual(active);
  }
  const limited = await run('1.21.5', '1.21.4', {
    [state]: json({ variants: {
      'axis=y,creaking_heart_state=awake': { model: 'block/creaking_heart_awake' },
      'axis=y,creaking_heart_state=dormant': { model: 'block/creaking_heart_dormant' },
    } }),
  });
  expect(read(limited.out[state]).variants).toEqual({ 'active=true,axis=y': { model: 'block/creaking_heart_active' } });
  expect(limited.report.details.find(d => d.filename === state)?.warning).toBe(true);
});

it('does not shadow legacy chain geometry with a missing template or change a supplied parent', async () => {
  const template = block + 'template_chain.json', path = block + 'iron_chain.json';
  const files = {
    [path]: json({ parent: 'minecraft:block/template_chain', textures: { texture: 'minecraft:block/iron_chain' } }),
    [states + 'iron_chain.json']: json({ variants: { 'axis=y': { model: 'minecraft:block/iron_chain' } } }),
    [tex + 'block/iron_chain.png']: first,
  };
  for (const reverse of [false, true]) {
    const { out, report } = await run('1.21.9', '1.21.7', files, {}, reverse);
    expect(out[tex + 'block/chain.png']).toEqual(first);
    expect(out[block + 'chain.json']).toBeUndefined();
    expect(read(out[states + 'chain.json']).variants['axis=y'].model).toBe('minecraft:block/chain');
    expect(report.details.find(d => d.filename === path)).toMatchObject({ status: 'skipped', warning: true });
    const parent = json({ parent: 'block/cube_all', textures: { all: '#texture' } });
    const custom = await run('1.21.9', '1.21.7', { ...files, [template]: parent }, {}, reverse);
    expect(custom.out[template]).toEqual(parent);
    expect(read(custom.out[block + 'chain.json'])).toEqual({ parent: 'minecraft:block/template_chain', textures: { texture: 'minecraft:block/chain' } });
  }
});

it('checks the lifetime of renamed IDs too, with explicit and detected input versions', async () => {
  const files = {
    [items + 'turtle_scute.json']: json(definition('minecraft:item/turtle_scute')),
    [item + 'turtle_scute.json']: json({ parent: 'item/generated', textures: { layer0: 'item/turtle_scute' } }),
    [tex + 'item/turtle_scute.png']: first,
    [states + 'iron_chain.json']: json({ variants: { 'axis=y': { model: 'block/iron_chain' } } }),
    [block + 'iron_chain.json']: json({ textures: { texture: 'block/iron_chain' } }),
    [tex + 'block/iron_chain.png']: second,
  };
  for (const opts of [{}, { sourceJavaVersionId: undefined }]) {
    const { report } = await run('1.21.11', '1.12.2', files, opts);
    expect(report.convertedCount).toBe(0);
    for (const path of Object.keys(files)) expect(report.details.find(d => d.filename === path))
      .toMatchObject({ status: 'skipped', warning: true });
    const introduced = await run('1.21.11', '1.16.0', files, opts);
    expect(introduced.out[tex + 'block/chain.png']).toEqual(second);
    expect(introduced.out[tex + 'item/scute.png']).toEqual(first);
  }
});

it('keeps only valid heart animation slots when the target has no dormant state', async () => {
  const base = blocks + 'creaking_heart_side_', tile = 'creaking_heart_side', fb = 'textures/flipbook_textures.json';
  const paths = ['inactive', 'dormant', 'active'].map(s => base + s);
  const input = { [paths[1] + '.png']: first, [paths[2] + '.png']: second,
    [fb]: json([1, 2].map(i => ({ atlas_tile: tile, atlas_index: i, flipbook_texture: paths[i], ticks_per_frame: i }))) };
  const variants: Files[] = [{}, { [terrain]: data({ [tile]: { textures: paths } }) }];
  for (const extra of variants) {
    const { out, report } = await run('1.26.70', '1.21.50', { ...input, ...extra });
    expect(read(out[fb])).toEqual([{ atlas_tile: tile, atlas_index: 1, flipbook_texture: paths[2], ticks_per_frame: 2 }]);
    expect(out[paths[2] + '.png']).toEqual(second);
    expect(out[paths[1] + '.png']).toBeUndefined();
    expect(report.details.find(d => d.filename === fb)?.warning).toBe(true);
  }
});

it('uses a supplied single or directory sprite before binding Java colors to Bedrock, including companions', async () => {
  const blocksFile = root + 'atlases/blocks.json', itemFile = root + 'atlases/items.json';
  const src = 'assets/custom/textures/coat.png', edge = tex + 'paint/blade.png';
  for (const from of ['1.19.3', '1.21.9', '1.21.11']) {
    const all = { type: 'single', resource: 'custom:coat', sprite: 'minecraft:block/panel' };
    const blade = { type: 'directory', source: 'paint', prefix: 'item/own/' };
    const files = {
      [block + 'stone.json']: json({ parent: 'block/cube_all', textures: { all: 'block/panel' } }),
      [item + 'diamond_sword.json']: json({ parent: 'item/handheld', textures: { layer0: 'minecraft:item/own/blade' } }),
      [src]: first, [edge]: second, [edge.replace('.png', '_n.png')]: first,
      [blocksFile]: json({ sources: from === '1.21.11' ? [all] : [all, blade] }),
      ...(from === '1.21.11' ? { [itemFile]: json({ sources: [blade] }) } : {}),
    };
    for (const reverse of [false, true]) {
      const { out } = await run(from, '1.26.70', files, { enablePbrConversion: true }, reverse);
      expect(out[blocks + 'stone.png']).toEqual(first);
      expect(out[icons + 'diamond_sword.png']).toEqual(second);
      expect(out[icons + 'diamond_sword.texture_set.json']).toBeDefined();
      expect(read(out[catalog]).texture_data.sword.textures[4]).toBe(icons + 'diamond_sword');
    }
  }
});

it('does not preserve an obsolete overlay declaration as an active 1.21.9+ layer', async () => {
  const stone = tex + 'block/stone.png';
  const { out } = await run('1.21.7', '1.21.9', {
    'pack.mcmeta': json({ pack: { pack_format: 64 }, overlays: { entries: [{ directory: 'art', formats: [64, 69] }] } }),
    [stone]: first, ['art/' + stone]: second,
  });
  expect(out[stone]).toEqual(second);
  expect(read(out['pack.mcmeta']).overlays).toBeUndefined();
});

it('resolves the two 1.14 flowers by the Bedrock array or the flattened key, never a pre-1.14 Java role', async () => {
  const names = ['cornflower', 'lily_of_the_valley'];
  for (const name of names) {
    const java = tex + 'block/' + name, bedrock = blocks + 'flower_' + name;
    for (const version of ['1.12.0', '1.26.70']) {
      const be = await run('1.14.0', version, { [java + '.png']: first, [java + '_n.png']: second }, { enablePbrConversion: true });
      expect(be.out[bedrock + '.png']).toEqual(first);
      if (version === '1.12.0') {
        expect(be.out[bedrock + '.texture_set.json']).toBeUndefined();
        expect(be.out['packbridge-originals/' + java + '_n.png']).toEqual(second);
      } else expect(be.out[bedrock + '.texture_set.json']).toBeDefined();
      const entries = read(be.out[terrain]).texture_data;
      expect(version === '1.12.0' ? entries.red_flower.textures[9 + names.indexOf(name)] : entries[name].textures).toBe(bedrock);
      const back = await run(version, '1.14.0', be.out, { enablePbrConversion: true });
      expect(back.out[java + '.png']).toEqual(first);
      if (version === '1.12.0') {
        expect(back.out[java + '_n.png']).toBeUndefined();
        const supplied = await run(version, '1.14.0', {
          [bedrock + '.png']: first, [bedrock + '_normal.png']: second,
        }, { enablePbrConversion: true });
        expect(supplied.out[java + '_n.png']).toBeDefined();
      } else expect(back.out[java + '_n.png']).toBeDefined();
      for (const old of ['1.12.2', '1.13.0']) {
        const missing = await run(version, old, { [bedrock + '.png']: first });
        expect(missing.report.convertedCount).toBe(0);
        expect(missing.report.details.find(d => d.filename === bedrock + '.png')).toMatchObject({ status: 'skipped', warning: true });
      }
    }
  }
});

const eggRoles = [
  ['bee', icons + 'egg_bee', icons + 'spawn_eggs/spawn_egg_bee'],
  ['wandering_trader', icons + 'egg_wanderingtrader', icons + 'spawn_eggs/spawn_egg_wandering_trader'],
];

it.each(eggRoles)('follows the active %s spawn egg across Bedrock layouts and into Java', async (id, old, modern) => {
  const key = 'spawn_egg_' + id;
  const alias = tex + 'item/' + id + '_spawn_egg';
  for (const [src, dst, active, inactive] of [
    ['BE:1.21.50', 'BE:1.26.70', old, modern], ['BE:1.26.70', 'BE:1.21.50', modern, old],
  ]) {
    for (const reverse of [false, true]) {
      const files: Files = {
        [active + '.png']: first, [active + '_normal.png']: second,
        [active + '.texture_set.json']: json({ 'minecraft:texture_set': {
          color: active.split('/').pop(), normal: active.split('/').pop() + '_normal',
        } }),
      };
      const single = await run(src, dst, files, { enablePbrConversion: true }, reverse);
      expect(single.out[catalog]).toBeDefined();
      expect(read(single.out[catalog]).texture_data[key].textures).toBe(active);
      for (const [name, bytes] of Object.entries(files)) expect(single.out[name]).toEqual(bytes);

      files[inactive + '.png'] = second;
      files[catalog] = data({ egg_bee: { textures: [icons + 'egg_bee'] } });
      const both = await run(src, dst, files, {}, reverse);
      const defs = read(both.out[catalog]).texture_data;
      expect(defs[key].textures).toBe(active);
      expect(defs.egg_bee.textures).toEqual([icons + 'egg_bee']);
      expect(both.out[active + '.png']).toEqual(first);
      expect(both.out[inactive + '.png']).toEqual(second);
      const java = await run(src, '1.21.5', files, { enablePbrConversion: true }, reverse);
      expect(java.out[alias + '.png']).toEqual(first);
      expect(java.out[alias + '_n.png']).toBeDefined();
      expect(java.out[tex + 'item/wanderingtrader_spawn_egg.png']).toBeUndefined();
      const tinted = await run(src, '1.21.4', files, { enablePbrConversion: true }, reverse);
      expect(Object.keys(tinted.out).some(p => p.includes('_spawn_egg'))).toBe(false);
      expect(tinted.report.details.some(d => d.status === 'skipped' && d.reason)).toBe(true);
    }
    const same = await run(src, src, { [active + '.png']: first });
    expect(same.out[catalog]).toBeUndefined();
    expect(same.out[active + '.png']).toEqual(first);
  }
});

it('respects explicit spawn egg aliases, and never reactivates a stale color for a missing binding', async () => {
  const [, old, modern] = eggRoles[1];
  const alias = icons + 'custom_trader';
  const files: Files = {
    [catalog]: data({ spawn_egg_wandering_trader: { textures: alias } }),
    [old + '.png']: first, [modern + '.png']: first, [alias + '.png']: second,
  };
  const { out } = await run('BE:1.21.50', 'BE:1.26.70', files);
  expect(out[catalog]).toEqual(files[catalog]);
  const java = await run('BE:1.21.50', '26.4.0', files);
  expect(java.out[tex + 'item/wandering_trader_spawn_egg.png']).toEqual(second);
  delete files[alias + '.png'];
  const missing = await run('BE:1.21.50', '26.4.0', files);
  expect(Object.keys(missing.out).some(p => p.includes('spawn_egg'))).toBe(false);
  expect(missing.report.details.some(d => d.status === 'skipped' && d.reason)).toBe(true);
});

it('preserves the active spawn egg texture set when a separate image supplies the color', async () => {
  const [, src] = eggRoles[1];
  const files = {
    [src + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'custom', normal: 'custom_normal' } }),
    [icons + 'custom.png']: first, [icons + 'custom_normal.png']: second,
  };
  const { out } = await run('BE:1.21.50', 'BE:1.26.70', files, { enablePbrConversion: true });
  expect(out[catalog]).toBeDefined();
  expect(read(out[catalog]).texture_data.spawn_egg_wandering_trader.textures).toBe(src);
  for (const [p, bytes] of Object.entries(files)) expect(out[p]).toEqual(bytes);
  const je = await run('BE:1.21.50', '26.4.0', files, { enablePbrConversion: true });
  expect(je.out[tex + 'item/wandering_trader_spawn_egg.png']).toEqual(first);
  expect(je.out[tex + 'item/wandering_trader_spawn_egg_n.png']).toBeDefined();
});

it('rejects ambiguous spawn egg substitutions and keeps unrelated items and explicit singleton entries', async () => {
  const [, old, modern] = eggRoles[1];
  const item = icons + 'custom';
  const files = { [old + '.png']: second, [modern + '.png']: second, [item + '.png']: first, [icons + 'stick.png']: first };
  for (const [refs, chosen] of [[[item], first], [[old, modern], undefined]] as const) {
    const { out, report } = await run('BE:1.21.50', '26.4.0', {
      ...files, [catalog]: data({ spawn_egg_wandering_trader: { textures: refs } }),
    });
    expect(out[tex + 'item/stick.png']).toEqual(first);
    expect(out[tex + 'item/wandering_trader_spawn_egg.png']).toEqual(chosen);
    expect(out[tex + 'item/wanderingtrader_spawn_egg.png']).toBeUndefined();
    if (!chosen) expect(report.details.some(x => x.warning && x.reason?.includes('spawn egg'))).toBe(true);
  }
});

it('does not publish missing spawn egg material references or assume a layout for an unlisted release', async () => {
  const [, old, modern] = eggRoles[1];
  const set = old + '.texture_set.json';
  const missing = await run('BE:1.21.50', 'BE:1.26.70', {
    [set]: json({ 'minecraft:texture_set': { color: 'missing' } }), [icons + 'stick.png']: first,
  });
  expect(missing.out[catalog]).toBeUndefined();
  expect(missing.out[set]).toBeDefined();
  expect(missing.report.details.some(x => x.filename === set && x.warning)).toBe(true);
  for (const [from, to, name] of [
    ['1.17.0', '1.26.70', old], ['1.26.70', '1.26.71', modern], ['1.21.40', '1.26.60', old],
  ]) {
    const path = name + '.png';
    const { out, report } = await run('BE:' + from, 'BE:' + to, { [path]: first });
    expect(out[catalog]).toBeUndefined();
    expect(out[path]).toEqual(first);
    expect(report.details.some(x => x.filename === path && x.warning && x.reason?.includes('spawn egg'))).toBe(true);
  }
});

const quartzBottom = blocks + 'quartz_block_bottom';
const quartzTop = blocks + 'quartz_block_top';
const stairDown = 'stair_quartz_block_bottom', slabDown = 'quartz_slab_bottom';

it.each([
  ['1.16.0', '1.18.0', stairDown, quartzBottom],
  ['1.26.70', '1.12.0', stairDown, quartzTop],
  ['1.21.50', '1.21.0', slabDown, quartzTop],
  ['1.21.0', '1.26.70', slabDown, quartzBottom],
])('retains the selected quartz underside %s → %s without rebinding the other faces', async (from, to, role, stem) => {
  for (const reverse of [false, true]) {
    const files: Files = {
      [quartzTop + '.png']: first, [quartzBottom + '.png']: second,
      [stem + '_normal.png']: image(16, 16, 127),
      [stem + '.texture_set.json']: json({ 'minecraft:texture_set': {
        color: stem.slice(blocks.length), normal: stem.slice(blocks.length) + '_normal',
      } }),
    };
    if (reverse) files[terrain] = data({ keep: { textures: blocks + 'red' } });
    const { out } = await run('BE:' + from, 'BE:' + to, files, { enablePbrConversion: true }, reverse);
    expect(out[terrain]).toBeDefined();
    const table = read(out[terrain]).texture_data;
    const split = from === '1.21.0';
    const block = out['blocks.json'] && read(out['blocks.json']);
    const key = split ? block.quartz_slab.textures.down : role;
    if (split) {
      expect(key).not.toBe(slabDown);
      expect(table[slabDown]).toBeUndefined(); // the double slab still uses the target default
      expect(block.quartz_double_slab).toBeUndefined();
      expect(block.quartz_slab.textures).toMatchObject({ up: 'quartz_slab_top', side: 'quartz_slab_side' });
    } else expect(block).toBeUndefined();
    expect(table[key]).toEqual({ textures: stem });
    expect(Object.keys(table).sort()).toEqual([key, ...(reverse ? ['keep'] : [])].sort());
    for (const [path, bytes] of Object.entries(files)) if (path !== terrain) expect(out[path]).toEqual(bytes);
  }
});

it('respects custom quartz keys and existing block overrides including an occupied private tile', async () => {
  const old = 'BE:1.21.0', current = 'BE:1.21.50';
  const custom = { textures: blocks + 'user' };
  const original = { format_version: '1.21.40', stone: { textures: 'keep' } };
  const src = { [quartzBottom + '.png']: first, [blocks + 'user.png']: second };
  for (const attrs of [{ sound: 'glass', textures: 'user' }, { textures: { down: 'user' } }]) {
    const pack = { ...src, 'blocks.json': json({ ...original, quartz_slab: attrs }), [terrain]: data({ user: custom }) };
    const { out } = await run(old, current, pack);
    for (const [p, bytes] of Object.entries(pack)) expect(out[p]).toEqual(bytes);
  }
  const names = { [slabDown]: custom, [stairDown]: custom };
  const explicit = await run(old, current, { ...src, [terrain]: data(names) });
  expect(read(explicit.out[terrain]).texture_data).toEqual(names);
  expect(explicit.report.details.some(x => x.warning && x.reason?.includes('double slab'))).toBe(true);
  const id = 'packbridge_quartz_slab_bottom';
  const collision = await run(old, current, { ...src, [terrain]: data({ [id]: custom }) });
  expect(read(collision.out[terrain]).texture_data[id]).toEqual(custom);
  expect(collision.out['blocks.json']).toBeUndefined();
  expect(collision.report.details.some(x => x.warning && x.reason?.includes('quartz'))).toBe(true);
  const extension = await run(old, current, { ...src, 'blocks.json': json(original) });
  expect(read(extension.out['blocks.json'])).toMatchObject(original);
  expect(read(extension.out['blocks.json']).quartz_slab.textures.down).toBe(id);
});

it('does not invent quartz face sources for missing, ambiguous or undocumented materials', async () => {
  for (const [from, to, path] of [
    ['1.17.0','1.26.70',quartzTop + '.png'], ['1.21.0','1.26.71',quartzBottom + '.png'],
    ['1.20.60','1.16.0',quartzTop + '.png'], ['1.16.0','1.26.70',quartzTop + '.png'],
    ['1.21.0','1.26.70',quartzBottom + '.texture_set.json'],
  ]) {
    const file = path.endsWith('.png') ? first : json({ 'minecraft:texture_set': { color: 'missing' } });
    const { out, report } = await run('BE:' + from, 'BE:' + to, { [path]: file, [blocks + 'stone.png']: second });
    expect(out[terrain]).toBeUndefined();
    expect(out['blocks.json']).toBeUndefined();
    expect(out[path]).toEqual(file);
    expect(report.details.some(x => x.warning && x.filename === path && x.reason?.includes('quartz'))).toBe(true);
  }
  const only = { [quartzTop + '.png']: first };
  for (const to of ['1.21.50','1.26.70']) {
    const { out } = await run('BE:1.21.50', 'BE:' + to, only);
    expect(out[terrain]).toBeUndefined();
    expect(out['blocks.json']).toBeUndefined();
    expect(out[quartzTop + '.png']).toEqual(first);
  }
});

it('avoids binding another block or flipbook to a generated quartz underside', async () => {
  const key = 'packbridge_quartz_slab_bottom';
  const book = 'textures/flipbook_textures.json';
  const cases: Files[] = [
    { 'blocks.json': json({ stone: { textures: key } }) },
    { 'blocks.json': json({ stone: { textures: { side: key } } }) },
    { 'blocks.json': json({ 'minecraft:quartz_slab': { textures: 'alias' } }) },
    { 'blocks.json': json({ quartz_slab: null }) },
    { [book]: json([{ atlas_tile: key, flipbook_texture: blocks + 'user', ticks_per_frame: 5 }]) },
  ];
  for (const original of cases) {
    const { out, report } = await run('BE:1.21.0', 'BE:1.21.50', { [quartzBottom + '.png']: first, ...original });
    for (const [p, bytes] of Object.entries(original)) expect(out[p]).toEqual(bytes);
    expect(out[terrain]).toBeUndefined();
    expect(report.details.some(x => x.warning && x.reason?.includes('quartz'))).toBe(true);
  }
});

const breakDust = ['straw_bed_particle', 'shelf_mushroom_particle'];
const dustFolder = 'textures/particle/';
it.each(breakDust)('resolves the block model particle %s through the terrain atlas, not the Java particle folder', async id => {
  const frames = image(16, 32, 81);
  const je = tex + 'block/' + id, be = dustFolder + id;
  for (const reverse of [false, true]) {
    const java = await run('BE:1.26.50', '26.3.0', {
      [be + '.png']: frames, [be + '_normal.png']: frames,
      [be + '.texture_set.json']: json({ 'minecraft:texture_set': {
        color: id, normal: id + '_normal', metalness_emissive_roughness_subsurface: id + '_mers',
      } }),
      [be + '_mers.tga']: encodeRgbaToTgaSync(16, 32, new Uint8Array(16 * 32 * 4).fill(21)),
      [blocks + id + '_mers.tga']: encodeRgbaToTgaSync(16, 32, new Uint8Array(16 * 32 * 4).fill(128)),
      [blocks + id + '.png']: second,
      'textures/flipbook_textures.json': json([{ atlas_tile: id, flipbook_texture: be, ticks_per_frame: 9 }]),
    }, { enablePbrConversion: true }, reverse);
    expect(java.out[je + '.png']).toEqual(frames);
    expect(java.out[je + '_n.png']).toBeDefined();
    expect(decodePngToRgbaSync(java.out[je + '_s.png'])?.rgba[0]).toBe(234);
    expect(read(java.out[je + '.png.mcmeta']).animation.frametime).toBe(9);
    expect(java.out[tex + 'particle/' + id + '.png']).toBeUndefined();
    expect(java.report.details.some(x => x.filename === blocks + id + '.png' && x.warning)).toBe(true);

    const bedrock = await run('26.4.0', 'BE:1.26.70', {
      [je + '.png']: frames, [je + '_n.png']: frames,
      [je + '.png.mcmeta']: json({ animation: { frametime: 6 } }), [tex + 'particle/' + id + '.png']: second,
    }, { enablePbrConversion: true }, reverse);
    expect(bedrock.out[be + '.png']).toEqual(frames);
    expect(bedrock.out[be + '_normal.png']).toBeDefined();
    expect(read(bedrock.out[terrain]).texture_data[id].textures).toBe(be);
    expect(read(bedrock.out['textures/flipbook_textures.json'])).toContainEqual(expect.objectContaining({
      atlas_tile: id, flipbook_texture: be, ticks_per_frame: 6,
    }));
  }
});

it('uses explicit terrain aliases for block model particles, including packs from the previous converter', async () => {
  const id = breakDust[0], be = dustFolder + id, je = tex + 'block/' + id;
  for (const alias of [blocks + id, blocks + 'dust', dustFolder + 'user']) {
    const preferred = alias.split('/').pop();
    const files = {
      [terrain]: data({ [id]: { textures: alias } }), [be + '.png']: second,
      [alias + '.png']: first, [alias + '_normal.png']: first,
      [alias + '.texture_set.json']: json({ 'minecraft:texture_set': { color: preferred, normal: preferred + '_normal' } }),
    };
    const { out } = await run('BE:1.26.60', '26.4.0', files, { enablePbrConversion: true });
    expect(out[je + '.png']).toEqual(first);
    expect(out[je + '_n.png']).toBeDefined();
    expect(out[tex + 'particle/' + id + '.png']).toBeUndefined();
  }
  for (const textures of [dustFolder + 'absent', [be, blocks + 'dust']]) {
    const { out, report } = await run('BE:1.26.70', '26.4.0', {
      [terrain]: data({ [id]: { textures } }), [be + '.png']: first, [blocks + 'stone.png']: second,
    });
    expect(out[je + '.png']).toBeUndefined();
    expect(report.details.some(x => x.warning && x.filename === terrain)).toBe(true);
  }
});

it('does not invent block model particles on older targets, for unknown pairs or from orphan PBR maps', async () => {
  const id = breakDust[1];
  for (const [from, to, stem, suffix] of [
    ['26.4.0', 'BE:1.21.50', tex + 'block/' + id, '_n'],
    ['26.3.0', 'BE:1.26.71', tex + 'block/' + id, '_n'],
    ['BE:1.26.70', '26.2.0', dustFolder + id, '_normal'],
    ['BE:1.26.71', '26.4.0', dustFolder + id, '_normal'],
    ['BE:1.26.60', 'BE:1.21.50', dustFolder + id, '_normal'],
  ]) {
    const { out, report } = await run(from, to, { [stem + '.png']: first, [stem + suffix + '.png']: second }, { enablePbrConversion: true });
    expect(Object.keys(out)).toHaveLength(0);
    expect(report.convertedCount).toBe(0);
    expect(report.details.some(d => d.warning && d.filename === stem + '.png')).toBe(true);
  }
  for (const [from, to, path] of [
    ['26.4.0', 'BE:1.26.70', tex + 'block/' + id + '_n.png'],
    ['BE:1.26.60', '26.3.0', dustFolder + id + '_normal.png'],
  ]) {
    const { out, report } = await run(from, to, { [path]: first }, { enablePbrConversion: true });
    expect(Object.keys(out)).toHaveLength(0);
    expect(report.details.some(d => d.warning && d.filename === path)).toBe(true);
  }
});

it('keeps the block model particle color but never mixes another material into a conflicting texture set', async () => {
  const id = breakDust[0], be = dustFolder + id, je = tex + 'block/' + id;
  for (const reverse of [true, false]) {
    const files = {
      [be + '.png']: first, [dustFolder + 'alt.png']: second, [dustFolder + 'alt_normal.png']: second,
      [be + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'alt', normal: 'alt_normal' } }),
    };
    const { out, report } = await run('BE:1.26.60', '26.4.0', files, { enablePbrConversion: true }, reverse);
    expect(out[je + '.png']).toEqual(first);
    expect(out[je + '_n.png']).toBeUndefined();
    expect(report.details.some(d => d.warning && d.filename === be + '.texture_set.json')).toBe(true);
    const alias = await run('BE:1.26.60', '26.4.0', {
      [be + '.texture_set.json']: files[be + '.texture_set.json'],
      [dustFolder + 'alt.png']: second, [dustFolder + 'alt_normal.png']: second,
    }, { enablePbrConversion: true }, reverse);
    expect(alias.out[je + '.png']).toEqual(second);
    expect(alias.out[je + '_n.png']).toBeDefined();
  }
});

it('matches a block model particle flipbook to its single active slot, including explicit index 0', async () => {
  const id = breakDust[0], be = dustFolder + id, je = tex + 'block/' + id;
  for (const stem of [dustFolder + 'alt', be]) for (const reverse of [true, false]) {
    const strip = image(16, 32, 78);
    const entry = { atlas_tile: id, flipbook_texture: stem, atlas_index: 0, ticks_per_frame: 8 };
    const { out } = await run('BE:1.26.60', '26.4.0', {
      [terrain]: data({ [id]: { textures: stem } }), [stem + '.png']: strip,
      'textures/flipbook_textures.json': json([
        { ...entry, atlas_index: 1, ticks_per_frame: 14 }, entry, { ...entry, atlas_tile: 'other', ticks_per_frame: 27 },
      ]),
    }, {}, reverse);
    expect(out[je + '.png']).toEqual(strip);
    expect(out[je + '.png.mcmeta'] && read(out[je + '.png.mcmeta']).animation.frametime).toBe(8);
  }
});

it('preserves block model particle images with a warning across unsampled Bedrock layouts', async () => {
  const path = dustFolder + breakDust[1] + '.png';
  for (const pair of [['BE:1.26.60', 'BE:1.26.71'], ['BE:1.26.71', 'BE:1.26.60']]) {
    const { out, report } = await run(pair[0], pair[1], { [path]: first });
    expect(out[path]).toEqual(first);
    expect(report.details.some(d => d.warning && d.filename === path)).toBe(true);
  }
});

const mangroveSign = 'textures/entity/mangrove_sign', mangroveWood = blocks + 'mangrove_planks';
const standing = 'mangrove_standing_sign', wall = 'mangrove_wall_sign';
const signMaterial = {
  [mangroveSign + '.png']: image(64, 32, 76), [mangroveWood + '.png']: second,
  [icons + 'mangrove_sign.png']: first, [mangroveSign + '_normal.png']: image(64, 32, 101),
  [mangroveWood + '_normal.png']: first,
};

it.each(['1.20.0', '1.20.80', '1.21.0', '1.21.50', '1.26.70'])(
  'keeps the two 1.19 mangrove sign terrain roles separate from the hanging sign in %s', async version => {
    for (const reverse of [true, false]) {
      const { out } = await run('BE:1.19.0', 'BE:' + version, signMaterial, { enablePbrConversion: true }, reverse);
      expect(out['blocks.json']).toBeDefined();
      const table = read(out[terrain]).texture_data, faces = read(out['blocks.json']);
      expect(faces.format_version).toEqual(['1.21.50', '1.26.70'].includes(version) ? '1.21.40' : [1, 1, 0]);
      for (const id of [standing, wall]) {
        expect(faces[id].sound).toBe('wood');
        expect(table[faces[id].textures].textures).toBe(mangroveSign);
      }
      expect(table.mangrove_sign).toBeUndefined();
      expect(faces.mangrove_hanging_sign).toBeUndefined();
      const down = await run('BE:' + version, 'BE:1.19.0', signMaterial, {}, reverse);
      expect(read(down.out[terrain]).texture_data.mangrove_sign.textures).toBe(mangroveWood);
      expect(down.out['blocks.json']).toBeUndefined();
      for (const [path, bytes] of Object.entries(signMaterial)) {
        expect(out[path]).toEqual(bytes);
        expect(down.out[path]).toEqual(bytes);
      }
    }
  },
);

it('preserves explicit mangrove sign keys and changes only the remaining vanilla terrain role', async () => {
  const extra = { sound: 'wood', textures: 'mine' };
  const files = { ...signMaterial, 'blocks.json': json({ format_version: [1, 1, 0], [wall]: extra, [standing]: {
    textures: 'mangrove_sign', sound: 'wood', isotropic: true,
  }}), [terrain]: data({ mine: { textures: blocks + 'stone' } }), [blocks + 'stone.png']: second };
  const { out } = await run('BE:1.19.0', 'BE:1.26.70', files);
  const updated = read(out['blocks.json']), slots = read(out[terrain]).texture_data;
  expect(updated[wall]).toEqual(extra);
  expect(updated[standing].isotropic).toBe(true);
  expect(slots.mine.textures).toBe(blocks + 'stone');
  expect(slots[updated[standing].textures]?.textures).toBe(mangroveSign);
  for (const [from, to] of [['1.19.0', '1.20.0'], ['1.20.0', '1.19.0']]) {
    const explicit = data({ mangrove_sign: { textures: 'textures/blocks/local' } });
    const held = await run('BE:' + from, 'BE:' + to, { ...signMaterial, [terrain]: explicit, [blocks + 'local.png']: first });
    expect(held.out[terrain]).toEqual(explicit);
    expect(held.out['blocks.json']).toBeUndefined();
  }
});

it('does not rebind mangrove sign textures when the color is missing or layout is unverified', async () => {
  for (const [from, to, input] of [
    ['1.19.0', '1.20.0', mangroveWood], ['1.26.70', '1.19.0', mangroveSign],
    ['1.19.0', '1.26.71', mangroveSign], ['1.19.40', '1.20.0', mangroveSign],
  ]) {
    const { out, report } = await run('BE:' + from, 'BE:' + to, { [input + '.png']: first });
    expect(out[input + '.png']).toEqual(first);
    expect(out[terrain]).toBeUndefined();
    expect(out['blocks.json']).toBeUndefined();
    expect(report.details.some(d => d.warning && d.reason?.includes('mangrove'))).toBe(true);
  }
  for (const [from, to] of [['1.19.0', '1.19.0'], ['1.20.0', '1.26.70'], ['1.26.70', '1.20.0']]) {
    const { out, report } = await run('BE:' + from, 'BE:' + to, signMaterial);
    expect(out[terrain]).toBeUndefined();
    expect(out['blocks.json']).toBeUndefined();
    expect(report.details.some(d => d.warning && d.reason?.includes('mangrove'))).toBe(false);
  }
});

it('protects existing mangrove sign definitions on atlas and block collisions', async () => {
  const key = 'packbridge_mangrove_sign';
  const conflicts: Files[] = [
    { [terrain]: data({ [key]: { textures: blocks + 'stone' } }) },
    { 'blocks.json': json({ stone: { textures: key } }) },
    { 'blocks.json': json({ ['minecraft:' + standing]: { textures: key } }) },
    { 'blocks.json': json({ [wall]: null }) },
    { 'textures/flipbook_textures.json': json([{ atlas_tile: key, flipbook_texture: blocks + 'stone' }]) },
  ];
  for (const extra of conflicts) {
    const { out, report } = await run('BE:1.19.0', 'BE:1.26.70', { ...signMaterial, ...extra });
    for (const [file, bytes] of Object.entries(extra)) expect(out[file]).toEqual(bytes);
    expect(report.details.some(x => x.warning && x.reason?.includes('mangrove'))).toBe(true);
  }
});

it('keeps incomplete mangrove sign metadata intact instead of activating the other material', async () => {
  for (const texture of [json({ texture_data: 'unsupported' }), data({ mangrove_sign: { textures: blocks + 'absent' } })]) {
    const { out, report } = await run('BE:1.26.70', 'BE:1.19.0', { ...signMaterial, [terrain]: texture });
    expect(out[terrain]).toEqual(texture);
    expect(report.details.some(d => d.warning && d.reason?.includes('mangrove'))).toBe(true);
  }
  const custom = json({ 'minecraft:texture_set': { color: 'absent_color' } });
  const { out, report } = await run('BE:1.19.0', 'BE:1.20.0', {
    [mangroveSign + '.texture_set.json']: custom, [blocks + 'stone.png']: first,
  }, { enablePbrConversion: true });
  expect(out[terrain]).toBeUndefined();
  expect(out[mangroveSign + '.texture_set.json']).toEqual(custom);
  expect(report.details.some(d => d.warning && d.reason?.includes('mangrove'))).toBe(true);
});

const cutter = tex + 'block/stonecutter_';
const oldCutter = blocks + 'stonecutter_';
const station = blocks + 'stonecutter2_';

it.each([false, true])('stonecutter uses the workstation, not the legacy cube, for color and normals (reverse=%s)', async reverse => {
  const files: Files = { [blocks + 'stone.png']: first };
  for (const face of ['top', 'bottom', 'side', 'other_side']) files[oldCutter + face + '.png'] = first;
  files[oldCutter + 'top_normal.png'] = first;
  const only = await run('BE:1.12.0', '1.14.0', files, { enablePbrConversion: true }, reverse);
  expect(Object.keys(only.out).filter(p => p.startsWith(cutter))).toEqual([]);
  for (const path of Object.keys(files).slice(1)) {
    expect(only.out['packbridge-originals/' + path]).toEqual(files[path]);
    expect(only.report.details.filter(d => d.filename === path)).toMatchObject([{ status: 'skipped', warning: true }]);
  }
  for (const face of ['top', 'bottom', 'side']) files[station + face + '.png'] = second;
  files[station + 'top_normal.png'] = second;
  const both = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: true }, reverse);
  for (const face of ['top', 'bottom', 'side']) expect(both.out[cutter + face + '.png']).toEqual(second);
  expect(decodePngToRgbaSync(both.out[cutter + 'top_n.png'])?.rgba[0]).toBe(144);
  expect(both.report.details.filter(d => d.filename === oldCutter + 'top_normal.png')).toHaveLength(1);
  delete files[station + 'top_normal.png'];
  const missing = await run('BE:1.26.70', '1.21.4', files, { enablePbrConversion: true }, reverse);
  expect(missing.out[cutter + 'top_n.png']).toBeUndefined();
});

it.each([false, true])('stonecutter resolves per-face block keys and the chosen animation and material (reverse=%s)', async reverse => {
  const frames = image(16, 48, 174);
  const files: Files = {
    'blocks.json': json({ stonecutter_block: { textures: { up: 'work', east: 'disc', west: 'disc' } } }),
    [terrain]: data({ work: { textures: blocks + 'rock' }, disc: { textures: { path: blocks + 'teeth' } },
      stonecutter2_bottom: { textures: oldCutter + 'bottom' } }),
    [blocks + 'rock.png']: second, [blocks + 'rock_normal.png']: second,
    [blocks + 'teeth.png']: frames, [oldCutter + 'bottom.png']: second,
    [station + 'top.png']: first, [station + 'top_normal.png']: first,
    [station + 'bottom.png']: first, [station + 'saw.png']: image(16, 48, 19),
    'textures/flipbook_textures.json': json([
      { atlas_tile: 'stonecutter2_saw', flipbook_texture: station + 'saw', ticks_per_frame: 2 },
      { atlas_tile: 'disc', atlas_index: 0, flipbook_texture: blocks + 'teeth', ticks_per_frame: 7, frames: [2, 0, 1] },
    ]),
  };
  const { out } = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: true }, reverse);
  for (const face of ['top', 'bottom']) expect(out[cutter + face + '.png']).toEqual(second);
  expect(decodePngToRgbaSync(out[cutter + 'top_n.png'])?.rgba[0]).toBe(144);
  expect(out[cutter + 'saw.png']).toEqual(frames);
  expect(read(out[cutter + 'saw.png.mcmeta']).animation).toMatchObject({ frametime: 7, frames: [2, 0, 1] });
});

it.each([[blocks + 'absent'], [[blocks + 'one', blocks + 'two']], [null]])('stonecutter rejects missing or conflicting overrides (%j)', async value => {
  const { out, report } = await run('BE:1.20.0', '1.14.0', {
    [terrain]: data({ stonecutter2_top: { textures: value } }),
    [blocks + 'stone.png']: second, [station + 'top.png']: first,
  });
  expect(out[cutter + 'top.png']).toBeUndefined();
  expect(out['packbridge-originals/' + station + 'top.png']).toEqual(first);
  expect(report.details.some(d => d.warning && /stonecutter/i.test(d.reason ?? ''))).toBe(true);
});

it('stonecutter respects both Bedrock roles, a target without the station, and an unrelated shared image', async () => {
  const files = { [station + 'top.png']: first, [oldCutter + 'top.png']: second, [blocks + 'stone.png']: first };
  const same = await run('BE:1.12.0', 'BE:1.26.70', files);
  for (const [path, bytes] of Object.entries(files)) expect(same.out[path]).toEqual(bytes);
  const early = await run('BE:1.26.70', '1.13.0', files);
  expect(Object.keys(early.out).some(p => p.startsWith(tex) && p.includes('stonecutter'))).toBe(false);
  const shared = await run('BE:1.26.70', '26.4.0', {
    ...files, [terrain]: data({ stonecutter2_top: { textures: blocks + 'stone' } }),
  });
  expect(shared.out[tex + 'block/stone.png']).toEqual(first);
  expect(shared.out[cutter + 'top.png']).toBeUndefined();
  expect(shared.report.details.some(d => d.warning)).toBe(true);
});

it('stonecutter keeps the old cube available when an active block key explicitly selects it', async () => {
  const { out } = await run('BE:1.26.70', '1.14.0', {
    'blocks.json': json({ stonecutter_block: { textures: { up: 'stonecutter_top' } } }),
    [blocks + 'stone.png']: first, [station + 'top.png']: first, [oldCutter + 'top.png']: second,
  });
  expect(out[cutter + 'top.png']).toEqual(second);
  expect(out['packbridge-originals/' + station + 'top.png']).toEqual(first);
});

it('stonecutter shares declared faces without claiming an unrelated diamond block', async () => {
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [terrain]: data({ stonecutter2_top: { textures: blocks + 'diamond_block' },
      stonecutter2_side: { textures: blocks + 'own' }, stonecutter2_bottom: { textures: blocks + 'own' } }),
    [blocks + 'own.png']: first, [blocks + 'diamond_block.png']: second, [station + 'top.png']: first,
  });
  expect(out[tex + 'block/diamond_block.png']).toEqual(second);
  expect(out[cutter + 'top.png']).toBeUndefined();
  expect(out[tex + 'block/own.png']).toBeUndefined();
  expect(out[cutter + 'side.png']).toEqual(first);
  expect(out[cutter + 'bottom.png']).toEqual(first);
  expect(report.details.filter(d => d.filename === blocks + 'own.png' && d.status === 'converted')
    .map(d => d.outputPath).sort()).toEqual([cutter + 'bottom.png', cutter + 'side.png']);
  expect(report.details.some(d => d.filename === blocks + 'diamond_block.png' && d.warning && /Shared stonecutter/.test(d.reason ?? ''))).toBe(true);
});

it('stonecutter holds only a conflicting side pair and keeps independently resolved faces', async () => {
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    'blocks.json': json({ stonecutter_block: { textures: { north: 'one', south: 'two' } } }),
    [station + 'top.png']: first, [station + 'side.png']: second,
  });
  expect(out[cutter + 'top.png']).toEqual(first);
  expect(out[cutter + 'side.png']).toBeUndefined();
  expect(report.details.some(d => d.warning && /stonecutter/i.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('stonecutter archives dedicated sidecars but still reads a shared normal (reverse=%s)', async reverse => {
  const name = blocks + 'other_normal.png';
  const files: Files = {
    [oldCutter + 'top.png']: first, [station + 'top.png']: second, [name]: second,
    [oldCutter + 'top.texture_set.json']: json({ 'minecraft:texture_set': {
      color: 'stonecutter_top', normal: 'other_normal', metalness_emissive_roughness: 'own_mer',
    } }),
    [blocks + 'own_mer.png']: first,
  };
  for (const enablePbrConversion of [true, false]) {
    const inactive = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion }, reverse);
    for (const p of [name, blocks + 'own_mer.png']) {
      expect(inactive.out['packbridge-originals/' + p]).toEqual(files[p]);
      expect(inactive.report.details.filter(d => d.filename === p)).toMatchObject([{ status: 'skipped', warning: true }]);
    }
    expect(inactive.out[tex + 'block/other_n.png']).toBeUndefined();
    expect(inactive.out[tex + 'block/own_s.png']).toBeUndefined();
  }
  files[station + 'top.texture_set.json'] = json({ 'minecraft:texture_set': {
    color: 'stonecutter2_top', normal: 'other_normal',
  } });
  const active = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: true }, reverse);
  expect(decodePngToRgbaSync(active.out[cutter + 'top_n.png'])?.rgba[0]).toBe(144);
  expect(active.report.details.filter(d => d.filename === name)).toMatchObject([{ status: 'converted' }]);
  expect(active.out['packbridge-originals/' + name]).toBeUndefined();
});

const piston = blocks + 'piston_';
const jp = tex + 'block/piston_';
const pistonRoles = [
  // Bedrock keys, Bedrock stems, modern Java stems
  ['top', 'inner', 'inner'],
  ['top_normal', 'top_normal', 'top'],
  ['top_sticky', 'top_sticky', 'top_sticky'],
  ['side', 'side', 'side'],
  ['bottom', 'bottom', 'bottom'],
] as const;

it.each([false, true])('piston keeps the normal face separate from an unbound top (reverse=%s)', async reverse => {
  const files = {
    [piston + 'top.png']: first, [piston + 'inner.png']: first,
    [piston + 'top_normal.png']: second, [piston + 'top_normal_normal.png']: second,
  };
  const { out, report } = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: true }, reverse);
  expect(out[jp + 'top.png']).toEqual(second);
  expect(out[jp + 'inner.png']).toEqual(first);
  expect(decodePngToRgbaSync(out[jp + 'top_n.png'])?.rgba[0]).toBe(144);
  expect(out['packbridge-originals/' + piston + 'top.png']).toEqual(first);
  expect(report.details.filter(d => d.filename === piston + 'top.png')).toMatchObject([{ status: 'skipped', warning: true }]);
  const explicit = await run('BE:1.12.0', '1.12.2', {
    ...files, [terrain]: data({ piston_top: { textures: [piston + 'top'] } }), [piston + 'inner.png']: second,
  }, { enablePbrConversion: true }, reverse);
  expect(explicit.out[tex + 'blocks/piston_top_normal.png']).toEqual(second);
  expect(explicit.out[tex + 'blocks/piston_inner.png']).toEqual(first);
  expect(explicit.out[tex + 'blocks/piston_inner_n.png']).toBeUndefined();
});

it.each([false, true])('piston binds each selected color and normal and rejects stale materials (reverse=%s)', async reverse => {
  const files: Files = {};
  const refs: Record<string, unknown> = {};
  for (const [i, [key, stem]] of pistonRoles.entries()) {
    const src = blocks + 'surface_' + i;
    refs['piston_' + key] = { textures: [src] };
    files[src + '.png'] = image(16, 16, 22 + i);
    files[src + '_normal.png'] = image(16, 16, 92 + i);
    files[piston + stem + '.png'] = first;
    files[piston + stem + '_normal.png'] = second;
  }
  files[terrain] = data(refs);
  const { out, report } = await run('BE:1.20.50', '1.13.0', files, { enablePbrConversion: true }, reverse);
  for (const [i, [, stem, id]] of pistonRoles.entries()) {
    expect(out[jp + id + '.png']).toEqual(files[blocks + 'surface_' + i + '.png']);
    expect(decodePngToRgbaSync(out[jp + id + '_n.png'])?.rgba[0]).toBe(92 + i);
    expect(report.details.filter(d => d.filename === piston + stem + '.png')).toMatchObject([{ status: 'skipped', warning: true }]);
  }
});

it.each(['BE:1.12.0', 'BE:1.26.70'])('piston generates all five terrain keys for %s', async version => {
  const files: Files = {};
  for (const [i, [, , id]] of pistonRoles.entries()) files[jp + id + '.png'] = image(16, 16, 95 + i);
  const { out } = await run('26.4.0', version, files);
  const atlas = read(out[terrain]).texture_data;
  for (const [key, stem, id] of pistonRoles) {
    expect(atlas['piston_' + key]?.textures).toEqual([piston + stem]);
    expect(out[piston + stem + '.png']).toEqual(files[jp + id + '.png']);
  }
  expect(atlas.piston_inner).toBeUndefined();
});

it.each([[null], [[blocks + 'missing']], [[blocks + 'a', blocks + 'b']]])('piston does not revive a missing or ambiguous inside (%j)', async value => {
  const { out, report } = await run('BE:1.26.70', '1.21.4', {
    [terrain]: data({ piston_top: { textures: value } }), [piston + 'inner.png']: first,
    [piston + 'top_normal.png']: second, [blocks + 'a.png']: first, [blocks + 'b.png']: second,
  });
  expect(out[jp + 'inner.png']).toBeUndefined();
  expect(out[jp + 'top.png']).toEqual(second);
  expect(report.details.some(d => d.warning && /piston/i.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('piston retains a selected color from a texture set when PBR is %s', async enabled => {
  const alias = blocks + 'driven', selected = blocks + 'simple';
  const files = {
    [terrain]: data({ piston_top: { textures: [alias] } }),
    [alias + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'simple', normal: 'other_normal' } }),
    [selected + '.png']: second, [blocks + 'other_normal.png']: second, [piston + 'inner.png']: first,
  };
  const { out } = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: enabled });
  expect(out[jp + 'inner.png']).toEqual(second);
  expect(!!out[jp + 'inner_n.png']).toBe(enabled);
  expect(out[tex + 'block/simple.png']).toBeUndefined();
});

it.each([false, true])('piston preserves the active outermost face when its image is shared (reverse=%s)', async reverse => {
  const { out, report } = await run('BE:1.26.70', '1.21.4', {
    [terrain]: data({ piston_top: { textures: piston + 'top_normal' } }),
    [piston + 'top_normal.png']: second, [piston + 'inner.png']: first,
    [blocks + 'stone.png']: first,
  }, {}, reverse);
  expect(out[jp + 'top.png']).toEqual(second);
  expect(out[jp + 'inner.png']).toEqual(second);
  expect(report.details.some(d => d.filename === piston + 'inner.png' && d.warning)).toBe(true);
});

it('piston reads keyed overrides and rejects conflicting placed faces without exporting loose aliases', async () => {
  const definition = { textures: { up: 'middle' }, carried_textures: { up: 'endcap' } };
  const files = {
    'blocks.json': json({ 'minecraft:piston': definition, sticky_piston: { textures: { up: 'middle' } } }),
    [terrain]: data({ middle: { textures: [blocks + 'orange'] }, endcap: { textures: [blocks + 'blue'] } }),
    [blocks + 'orange.png']: first, [blocks + 'blue.png']: second, [piston + 'inner.png']: second,
  };
  const { out } = await run('BE:1.26.70', '1.14.0', files);
  expect(out[jp + 'inner.png']).toEqual(first);
  expect(out[jp + 'top.png']).toEqual(second);
  const split = await run('BE:1.26.70', '1.14.0', { ...files, 'blocks.json': json({ piston: definition }) });
  expect(split.out[jp + 'inner.png']).toBeUndefined();
  expect(split.out[jp + 'top.png']).toEqual(second);
  expect(split.out[tex + 'block/orange.png']).toBeUndefined();
  expect(split.report.details.some(d => d.warning && /piston/i.test(d.reason ?? ''))).toBe(true);
});

it('piston collision overrides cannot displace the base, nor become unbound Java textures', async () => {
  const { out, report } = await run('BE:1.20.50', '26.4.0', {
    [piston + 'inner.png']: second, [blocks + 'swatch.png']: first,
    'blocks.json': json({ pistonArmCollision: { textures: 'unused_arm' } }),
    [terrain]: data({ unused_arm: { textures: blocks + 'swatch' } }),
  });
  expect(out[jp + 'inner.png']).toEqual(second);
  expect(out[tex + 'block/swatch.png']).toBeUndefined();
  expect(report.details.some(d => d.warning && /piston/i.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('piston shares all material channels but keeps each tile animation (reverse=%s)', async reverse => {
  const color = blocks + 'drive';
  const frames = image(16, 48, 36);
  const flips = ['piston_top', 'piston_top_normal'].map((atlas_tile, i) => ({
    atlas_tile, atlas_index: 0, flipbook_texture: color, ticks_per_frame: i + 3, frames: [2 - i, 0],
  }));
  const { out, report } = await run('BE:1.26.70', '1.12.2', {
    [color + '.png']: frames, [color + '_normal.png']: frames,
    [terrain]: data({ piston_top: { textures: [color] }, piston_top_normal: { textures: [color] } }),
    'textures/flipbook_textures.json': json(reverse ? flips.reverse() : flips),
  }, { enablePbrConversion: true }, reverse);
  for (const [i, id] of ['inner', 'top_normal'].entries()) {
    const path = tex + 'blocks/piston_' + id;
    expect(out[path + '.png']).toEqual(frames);
    expect(decodePngToRgbaSync(out[path + '_n.png'])?.rgba[0]).toBe(36);
    expect(read(out[path + '.png.mcmeta']).animation).toMatchObject({ frametime: i + 3, frames: [2 - i, 0] });
  }
  expect(report.details.filter(d => d.filename === color + '.png')).toMatchObject([{ status: 'converted' }, { status: 'converted' }]);
  expect(report.errorCount).toBe(0);
});

it.each([false, true])('piston resolves shared color names without stealing independent colors (PBR=%s)', async enabled => {
  const left = blocks + 'left', right = blocks + 'right';
  const set = json({ 'minecraft:texture_set': { color: 'side_alt' } });
  const files = {
    [terrain]: data({ piston_top: { textures: left }, piston_top_normal: { textures: right } }),
    [left + '.texture_set.json']: set, [right + '.texture_set.json']: set,
    [blocks + 'side_alt.png']: second, [blocks + 'side_alt.tga']: encodeRgbaToTgaSync(16, 16, decodePngToRgbaSync(first)!.rgba),
    [blocks + 'stone.png']: first,
  };
  const { out } = await run('BE:1.19.0', '26.4.0', files, { enablePbrConversion: enabled });
  expect(out[jp + 'top.png']).toEqual(second);
  expect(out[jp + 'inner.png']).toEqual(second);
  expect(out[tex + 'block/side_alt.png']).toBeUndefined();
  const shared = await run('BE:1.19.0', '26.4.0', {
    ...files, [right + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'stone' } }),
  }, { enablePbrConversion: enabled });
  expect(shared.out[tex + 'block/stone.png']).toEqual(first);
  expect(shared.out[jp + 'top.png']).toEqual(first);
  expect(shared.out[jp + 'inner.png']).toEqual(second);
});

it('piston exchanges two explicitly reassigned vanilla faces and does not revive unresolved color-only materials', async () => {
  const swapped = await run('BE:1.12.0', '26.4.0', {
    [terrain]: data({ piston_top: { textures: [piston + 'top_normal'] }, piston_top_normal: { textures: [piston + 'inner'] } }),
    [piston + 'inner.png']: first, [piston + 'top_normal.png']: second,
  });
  expect(swapped.out[jp + 'inner.png']).toEqual(second);
  expect(swapped.out[jp + 'top.png']).toEqual(first);
  const path = piston + 'inner.texture_set.json';
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [blocks + 'stone.png']: second, [path]: json({ 'minecraft:texture_set': { color: 'missing_color' } }),
  }, { enablePbrConversion: false });
  expect(out[jp + 'inner.png']).toBeUndefined();
  expect(report.details.filter(d => d.filename === path)).toMatchObject([{ status: 'skipped', warning: true }]);
});

it.each([false, true])('piston only exports channels of a resolved material and leaves shared maps usable (reverse=%s)', async reverse => {
  const mat = (color: string) => json({ 'minecraft:texture_set': {
    color, normal: 'second_normal', metalness_emissive_roughness: 'second_mer',
  } });
  const files = {
    [blocks + 'stone.png']: second, [piston + 'inner.texture_set.json']: mat('missing_color'),
    [blocks + 'second_normal.png']: first, [blocks + 'second_mer.png']: first,
  };
  const opts = { enablePbrConversion: true };
  const { out, report } = await run('BE:1.26.70', '26.4.0', files, opts, reverse);
  expect(Object.keys(out).filter(p => p.startsWith(tex + 'block/') && p.endsWith('.png'))).toEqual([tex + 'block/stone.png']);
  expect(report.details.some(d => d.warning && d.filename === piston + 'inner.texture_set.json')).toBe(true);
  const active = await run('BE:1.26.70', '26.4.0', {
    ...files, [piston + 'top_normal.png']: first, [piston + 'top_normal.texture_set.json']: mat('piston_top_normal'),
  }, opts, reverse);
  expect(active.out[jp + 'top_n.png']).toBeDefined();
  expect(active.out[jp + 'top_s.png']).toBeDefined();
  expect(active.out[jp + 'inner_n.png']).toBeUndefined();
});

it('piston projects a single animated tile onto both consumers of that key', async () => {
  const color = blocks + 'drive';
  const { out } = await run('BE:1.26.70', '1.12.2', {
    'blocks.json': json({ piston: { carried_textures: { up: 'piston_top' } } }),
    [color + '.png']: image(16, 48, 36), [terrain]: data({ piston_top: { textures: [color] } }),
    'textures/flipbook_textures.json': json([{
      atlas_tile: 'piston_top', flipbook_texture: color, ticks_per_frame: 5, frames: [2, 0],
    }]),
  });
  for (const id of ['inner', 'top_normal']) {
    const stem = tex + 'blocks/piston_' + id;
    expect(out[stem + '.png']).toBeDefined();
    expect(read(out[stem + '.png.mcmeta']).animation).toMatchObject({ frametime: 5, frames: [2, 0] });
  }
});

const commandBook = 'textures/flipbook_textures.json';
const commandBase = blocks + 'chain_command_block_conditional';
const commandKey = 'command_block_chain_conditional_side';
const commandSheet = image(16, 48, 78);
const commandTile = (path: string, tile = commandKey) => ({
  atlas_tile: tile, flipbook_texture: path, ticks_per_frame: 7, blend_frames: true, frames: [2, 0, 1],
});

it.each([false, true])('uses the selected command block strip, its frames and its material (reverse=%s)', async reverse => {
  const dest = tex + 'blocks/chain_command_block_conditional';
  const alt = blocks + 'moon';
  const still = commandBase + '_mipmap';
  const files = {
    [terrain]: data({ [commandKey]: { textures: still } }),
    [commandBook]: json([commandTile(alt)]),
    [commandBase + '.png']: image(16, 48, 99),
    [still + '.png']: second, [still + '_normal.png']: second,
    [alt + '.png']: commandSheet, [alt + '_normal.png']: image(16, 48, 77),
  };
  const { out, report } = await run('BE:1.26.70', '1.12.2', files, { enablePbrConversion: true }, reverse);
  expect(out[dest + '.png']).toEqual(commandSheet);
  expect(read(out[dest + '.png.mcmeta']).animation).toEqual({ frametime: 7, interpolate: true, frames: [2, 0, 1] });
  expect(decodePngToRgbaSync(out[dest + '_n.png'])?.rgba[0]).toBe(77);
  expect(Object.keys(out).filter(p => p.startsWith(tex) && /moon|_mipmap/.test(p))).toEqual([]);
  for (const file of [still, commandBase]) {
    expect(report.details.some(d => d.filename === file + '.png' && d.status === 'skipped' && d.warning)).toBe(true);
  }
});

it.each(['1.12.0', '1.20.0', '1.26.70'])('keeps a standalone Bedrock command fallback visible with a warning (%s)', async source => {
  const dest = tex + 'block/repeating_command_block_front';
  const color = blocks + 'repeating_command_block_front_mipmap.png';
  const { out, report } = await run('BE:' + source, '26.4.0', { [color]: first });
  expect(out[dest + '.png']).toEqual(first);
  expect(out[dest + '.png.mcmeta']).toBeUndefined();
  expect(out[dest + '_mipmap.png']).toBeUndefined();
  expect(report.details.some(d => d.filename === color && d.warning && /static/i.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('resolves a shared animated command block alias without choosing an arbitrary frame list (reverse=%s)', async reverse => {
  const path = blocks + 'pulse';
  const { out } = await run('BE:1.19.0', '26.4.0', {
    [path + '.png']: commandSheet, [commandBook]: json([
      commandTile(path), { ...commandTile(path, 'command_block_front'), frames: [0, 1], ticks_per_frame: 11 },
    ]),
  }, {}, reverse);
  for (const [id, speed] of [['chain_command_block_conditional', 7], ['command_block_front', 11]] as const) {
    const target = tex + 'block/' + id + '.png';
    expect(out[target]).toEqual(commandSheet);
    expect(read(out[target + '.mcmeta']).animation.frametime).toBe(speed);
  }
});

it.each([false, true])('holds unresolved command strips without resurrecting dormant images (reverse=%s)', async reverse => {
  const other = blocks + 'pulse';
  const files = {
    [blocks + 'stone.png']: second, [commandBase + '.png']: first,
    [commandBase + '_mipmap.png']: second,
  };
  for (const book of [[commandTile(other)], [commandTile(other), commandTile(commandBase)]]) {
    const { out, report } = await run('BE:1.26.70', '26.4.0', {
      ...files, [commandBook]: json(book),
      ...book.length > 1 ? { [other + '.png']: commandSheet } : {},
    }, {}, reverse);
    expect(out[tex + 'block/stone.png']).toEqual(second);
    expect(Object.keys(out).filter(p => p.startsWith(tex) && /command_block|pulse/.test(p))).toEqual([]);
    expect(report.details.some(d => d.warning && /command/i.test(d.reason ?? ''))).toBe(true);
  }
});

it.each([0, 1])('binds relative flipbook paths only for command tile index zero (%s)', async index => {
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [blocks + 'stone.png']: first, [commandBase + '.png']: first, [blocks + 'pulse.png']: commandSheet,
    [commandBook]: json([{ ...commandTile('blocks/pulse'), atlas_index: index }]),
    [blocks + 'independent.png']: first,
  });
  const dest = tex + 'block/chain_command_block_conditional.png';
  expect(out[tex + 'block/independent.png']).toEqual(first);
  expect(out[tex + 'block/pulse.png']).toBeUndefined();
  if (index === 0) {
    expect(out[dest]).toEqual(commandSheet);
    expect(read(out[dest + '.mcmeta']).animation.frames).toEqual([2, 0, 1]);
  } else {
    expect(out[dest]).toBeUndefined();
    expect(report.details.some(d => d.filename === blocks + 'pulse.png' && d.warning)).toBe(true);
  }
});

it('does not let an absent command strip suppress a different tile in the same flipbook', async () => {
  const pump = blocks + 'command_block_front';
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [pump + '.png']: commandSheet, [commandBase + '.png']: first,
    [commandBook]: json([commandTile(blocks + 'missing'), commandTile(pump, 'command_block_front')]),
  });
  expect(read(out[tex + 'block/command_block_front.png.mcmeta']).animation).toMatchObject({ frametime: 7, frames: [2, 0, 1] });
  expect(out[tex + 'block/chain_command_block_conditional.png']).toBeUndefined();
  expect(report.details.some(d => d.filename === commandBase + '.png' && d.warning)).toBe(true);
  expect(report.details.some(d => d.filename === commandBook && d.warning && d.reason?.includes('Unresolved'))).toBe(true);
});

it.each([false, true])('retains every available role of a shared command block and a different block (reverse=%s)', async reverse => {
  const src = blocks + 'signal';
  for (const tile of ['piston_bottom', 'stonecutter2_top']) {
    const other = tile === 'piston_bottom' ? tile : 'stonecutter_top';
    for (const target of ['1.8.0', '1.12.2', '1.14.0', '26.4.0']) {
      const { out, report } = await run('BE:1.26.70', target, {
        [blocks + 'stone.png']: second, [src + '.png']: commandSheet,
        [src + '_normal.png']: image(16, 48, 103),
        [terrain]: data({ [tile]: { textures: src } }),
        [commandBook]: json([commandTile(src), { ...commandTile(src, tile), ticks_per_frame: 11 }]),
      }, { enablePbrConversion: true }, reverse);
      const pre = tex + (target === '1.8.0' || target === '1.12.2' ? 'blocks/' : 'block/');
      expect(out[pre + 'stone.png']).toEqual(second);
      const faces = [
        ['chain_command_block_conditional', target !== '1.8.0', 7],
        [other, tile === 'piston_bottom' || pre === tex + 'block/', 11],
      ] as const;
      for (const [id, active, speed] of faces) {
        const name = pre + id;
        expect(out[name + '.png']).toEqual(active ? commandSheet : undefined);
        expect(!!out[name + '_n.png']).toBe(active);
        if (active) expect(read(out[name + '.png.mcmeta']).animation.frametime).toBe(speed);
        else expect(out[name + '.png.mcmeta']).toBeUndefined();
      }
      if (faces.some(([, active]) => !active)) expect(report.details.some(d => d.filename === src + '.png' && d.warning)).toBe(true);
    }
  }
});

it('does not apply conflicting command block atlas indices to an unambiguous face', async () => {
  const src = blocks + 'apart';
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [blocks + 'stone.png']: first, [src + '.png']: commandSheet,
    [commandBook]: json([{ ...commandTile(src), atlas_index: 0, atlas_tile_variant: 1 }]),
  });
  expect(out[tex + 'block/chain_command_block_conditional.png']).toBeUndefined();
  expect(out['packbridge-originals/' + src + '.png']).toEqual(commandSheet);
  expect(report.details.some(d => d.filename === commandBook && d.warning)).toBe(true);
});

it.each([false, true])('holds a static command block face whose target has no split sprite (pbr=%s)', async pbr => {
  const stem = commandBase + '_mipmap';
  const { out, report } = await run('BE:1.26.70', '1.8.0', {
    [blocks + 'stone.png']: second, [stem + '.png']: first, [stem + '_normal.png']: second,
  }, { enablePbrConversion: pbr });
  expect(out[tex + 'blocks/stone.png']).toEqual(second);
  expect(out['packbridge-originals/' + stem + '.png']).toEqual(first);
  expect(Object.keys(out).filter(path => path.startsWith(tex) && path.includes('command_block'))).toEqual([]);
  expect(report.details.filter(d => d.filename === stem + '.png')).toMatchObject([{ status: 'skipped', warning: true }]);
});

const singleCommand = tex + 'blocks/command_block';

it.each(['1.9.0', '1.12.2', '1.13.0', '26.4.0', 'BE:1.12.0', 'BE:1.26.70'])('expands the Java 1.8 command block into the normal block slots of %s', async target => {
  const be = target.startsWith('BE:');
  const normalized = be ? blocks : tex + (target === '1.9.0' || target === '1.12.2' ? 'blocks/' : 'block/');
  const files = {
    [singleCommand + '.png']: commandSheet,
    [singleCommand + '.png.mcmeta']: json({ animation: { frametime: 6, frames: [1, 0, 2] } }),
    [singleCommand + '_n.png']: image(16, 48, 119),
  };
  for (const reverse of [false, true]) {
    const { out, report } = await run('1.8.0', target, files, { enablePbrConversion: true, enableModelConversion: false }, reverse);
    expect(report.totalFiles).toBe(4);
    if (target === 'BE:1.12.0') {
      const map = singleCommand + '_n.png';
      expect(out['packbridge-originals/' + map]).toEqual(files[map]);
      expect(report.details.filter(d => d.filename === map)).toEqual([
        expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringContaining('1.16.100') }),
      ]);
    }
    for (const role of ['front', 'back', 'side', 'conditional']) {
      const name = 'command_block_' + role;
      const stem = normalized + name;
      expect(out[stem + '.png']).toEqual(commandSheet);
      if (target === 'BE:1.12.0') expect(out[stem + '_normal.png']).toBeUndefined();
      else expect(decodePngToRgbaSync(out[stem + (be ? '_normal.png' : '_n.png')])?.rgba[0]).toBe(119);
      if (be) {
        const key = name + (role === 'conditional' ? '_side' : '');
        expect(read(out[terrain]).texture_data[key].textures).toBe(stem);
        expect(read(out[commandBook])).toContainEqual(expect.objectContaining({
          atlas_tile: key, flipbook_texture: stem, ticks_per_frame: 6, frames: [1, 0, 2],
        }));
      } else {
        expect(read(out[stem + '.png.mcmeta']).animation).toMatchObject({ frametime: 6, frames: [1, 0, 2] });
      }
    }
    expect(report.details.filter(d => d.filename === singleCommand + '.png' && d.status === 'converted')).toHaveLength(4);
    expect(Object.keys(out).filter(p => /(?:repeating_|chain_)command_block|\/command_block\./.test(p))).toEqual([]);
  }
});

it.each([false, true])('keeps a supplied command side and its own material when splitting a legacy cube (reverse=%s)', async reverse => {
  const { out } = await run('1.8.0', 'BE:1.26.70', {
    [singleCommand + '.png']: commandSheet, [singleCommand + '_n.png']: image(16, 48, 103),
    [singleCommand + '.png.mcmeta']: frame, [singleCommand + '_side.png']: first,
    [singleCommand + '_side_n.png']: second,
  }, { enablePbrConversion: true }, reverse);
  expect(out[blocks + 'command_block_side.png']).toEqual(first);
  expect(decodePngToRgbaSync(out[blocks + 'command_block_side_normal.png'])?.rgba[0]).toBe(144);
  expect(out[blocks + 'command_block_front.png']).toEqual(commandSheet);
  expect(read(out[commandBook])).toHaveLength(3);
  expect(read(out[commandBook]).every((e: { atlas_tile: string }) => e.atlas_tile !== 'command_block_side')).toBe(true);
});

it.each(['1.12.2', '26.4.0', 'BE:1.26.70'])('does not multiply a missing or unusable legacy cube, a detached animation or a different-density map (%s)', async target => {
  const stem = target.startsWith('BE:') ? blocks : tex + (target === '1.12.2' ? 'blocks/' : 'block/');
  const clean = { [tex + 'blocks/stone.png']: second };
  const tape = singleCommand + '.png.mcmeta';
  const cases: Files[] = [
    { [tape]: frame },
    { [singleCommand + '_n.png']: first },
    { [singleCommand + '.png']: strToU8('not an image') },
    { [singleCommand + '.png']: image(16, 23, 33), [tape]: frame },
    { [singleCommand + '.png']: commandSheet },
    { [singleCommand + '.png']: commandSheet, [tape]: json({ animation: { height: 8 } }) },
    { [singleCommand + '.png']: commandSheet, [tape]: strToU8('{') },
  ];
  for (const files of cases) {
    const { out, report } = await run('1.8.0', target, { ...clean, ...files }, { enablePbrConversion: true });
    expect(Object.keys(out).filter(p => p.startsWith(stem + 'command_block'))).toEqual([]);
    for (const [name, bytes] of Object.entries(files)) {
      expect(out['packbridge-originals/' + name]).toEqual(bytes);
      expect(report.details.filter(d => d.filename === name)).toMatchObject([{ status: 'skipped', warning: true }]);
    }
  }
  const { out } = await run('1.8.0', target, { ...clean,
    [singleCommand + '.png']: first, [singleCommand + '_n.png']: commandSheet,
    [singleCommand + '_back.png.mcmeta']: frame,
  }, { enablePbrConversion: true });
  expect(out[stem + 'command_block_back.png']).toEqual(first);
  expect(out[stem + 'command_block_back.png.mcmeta']).toBeUndefined();
  expect(out[commandBook]).toBeUndefined();
  expect(out['packbridge-originals/' + singleCommand + '_back.png.mcmeta']).toEqual(frame);
  expect(out['packbridge-originals/' + singleCommand + '_n.png']).toEqual(commandSheet);
});

it('keeps the legacy cube for an independent Java model reference while projecting the standard faces', async () => {
  const { out } = await run('1.8.0', '26.4.0', {
    [item + 'diamond.json']: json({ parent: 'block/cube_all', textures: { all: 'blocks/command_block' } }),
    [singleCommand + '.png']: first,
  });
  const used = read(out[item + 'diamond.json']).textures.all;
  expect(out[tex + used + '.png']).toEqual(first);
  expect(out[tex + 'block/command_block_back.png']).toEqual(first);
});

it('keeps the original and warns on an unaudited Bedrock command block target or a custom shape', async () => {
  for (const target of ['BE:1.17.0', 'BE:1.26.71', 'BE:1.26.70']) {
    const { out, report } = await run('1.8.0', target, {
      [tex + 'blocks/stone.png']: second, [singleCommand + '.png']: first,
      ...(target.endsWith('.70') && { [block + 'command_block.json']: json({ elements: [] }) }),
    });
    expect(out['packbridge-originals/' + singleCommand + '.png']).toEqual(first);
    expect(Object.keys(out).filter(k => k.startsWith(blocks + 'command_block'))).toEqual([]);
    expect(report.details.some(d => d.filename === singleCommand + '.png' && d.warning && d.status === 'skipped')).toBe(true);
  }
});

it.each(['1.9.0', '26.4.0', 'BE:1.26.70'])('does not attach an orphan sidecar from the other folder to a command block face for %s', async target => {
  for (const reverse of [false, true]) {
    const front = tex + 'block/command_block_front';
    const { out, report } = await run('1.8.0', target, {
      [singleCommand + '.png']: first, [singleCommand + '_n.png']: second,
      [front + '_n.png']: first, [front + '.png.mcmeta']: frame,
    }, { enablePbrConversion: true }, reverse);
    const be = target.startsWith('BE');
    const stem = be ? blocks + 'command_block_front' : target === '1.9.0' ? singleCommand + '_front' : front;
    expect(decodePngToRgbaSync(out[stem + (be ? '_normal.png' : '_n.png')])?.rgba[0]).toBe(144);
    expect(out[stem + '.png.mcmeta']).toBeUndefined();
    for (const suffix of ['_n.png', '.png.mcmeta']) {
      expect(out['packbridge-originals/' + front + suffix]).toBeDefined();
      expect(report.details.filter(d => d.filename === front + suffix && d.warning && d.status === 'skipped')).toHaveLength(1);
    }
    const explicit = await run('1.8.0', target, {
      [singleCommand + '.png']: first, [singleCommand + '_front_n.png']: first, [front + '.png']: second,
    }, { enablePbrConversion: true }, reverse);
    expect(explicit.out[stem + '.png']).toEqual(second);
    expect(explicit.out[stem + (be ? '_normal.png' : '_n.png')]).toBeUndefined();
    expect(explicit.out['packbridge-originals/' + singleCommand + '_front_n.png']).toEqual(first);
  }
});

it('does not promote a frame outside the Java 1.8 command block strip', async () => {
  for (const index of [2, 3, -1]) {
    const { out } = await run('1.8.0', '26.4.0', {
      [tex + 'blocks/stone.png']: first, [singleCommand + '.png']: commandSheet,
      [singleCommand + '.png.mcmeta']: json({ animation: { frames: [{ index, time: 2 }, 0] } }),
    });
    const path = index === 2 ? tex + 'block/command_block_front.png' : 'packbridge-originals/' + singleCommand + '.png';
    expect(out[path]).toEqual(commandSheet);
    if (index !== 2) expect(out[tex + 'block/command_block_front.png']).toBeUndefined();
  }
});

it('reports physical input progress for the split command block, including held material', async () => {
  for (const normal of [second, commandSheet]) {
    const progress: number[][] = [];
    const input = zipSync({
      'pack.mcmeta': json({ pack: { pack_format: 1, description: 'Progress' } }),
      [singleCommand + '.png']: first, [singleCommand + '_n.png']: normal,
    }).slice().buffer;
    const { report } = await convertBuffer(input, 'command.zip', {
      direction: 'java-to-java', sourceJavaVersionId: '1.8.0', javaVersionId: '26.4.0',
      enableGuiConversion: false, enableAudioReencode: false,
    }, (i, n) => progress.push([i, n]));
    expect(report.totalFiles).toBe(3);
    expect(progress.at(-1)).toEqual([3, 3]);
    expect(progress.every(([i, n]) => i <= n)).toBe(true);
  }
});

it.each(['1.9.0', '26.4.0', 'BE:1.26.70'])('reports a held physical map separately from the generated face of the same name (%s)', async target => {
  for (const reverse of [false, true]) {
    const held = singleCommand + '_front_n.png';
    const original = singleCommand + '_n.png';
    const { out, report } = await run('1.8.0', target, {
      [singleCommand + '.png']: first, [original]: second, [held]: first,
    }, { enablePbrConversion: true }, reverse);
    expect(out['packbridge-originals/' + held]).toEqual(first);
    expect(report.details.filter(d => d.filename === held && d.status === 'skipped' && d.warning)).toHaveLength(1);
    expect(report.details.some(d => d.filename === original && d.status === 'skipped')).toBe(false);
  }
});

it.each(['1.9.0', '1.12.2', '1.13.0', '26.4.0', 'BE:1.12.0', 'BE:1.26.70'])('binds a fixed, unconditional command cube on Java 1.8 from %s', async source => {
  const be = source.startsWith('BE');
  const base = be ? blocks + 'command_block' : source === '1.9.0' || source === '1.12.2' ? singleCommand : tex + 'block/command_block';
  for (const reverse of [false, true]) {
    const { out, report } = await run(source, '1.8.0', {
      [base + '_front.png']: first, [base + '_back.png']: second,
      [base + '_side.png']: image(16, 16, 72), [base + '_conditional.png']: image(16, 16, 46),
      [base + '_front' + (be ? '_normal.png' : '_n.png')]: second,
    }, { enableModelConversion: true, enablePbrConversion: true }, reverse);
    const path = block + 'command_block.json';
    expect(out[path]).toBeDefined();
    const model = read(out[path]);
    const faces = model.elements[0].faces;
    for (const [direction, expected, rotation] of [
      ['north', 81, 0], ['south', 144, 0], ['up', 72, 0],
      ['down', 72, 180], ['west', 72, 270], ['east', 72, 90],
    ] as const) {
      const name = model.textures[faces[direction].texture.slice(1)];
      expect(decodePngToRgbaSync(out[tex + name + '.png'])?.rgba[0]).toBe(expected);
      expect(faces[direction].rotation ?? 0).toBe(rotation);
    }
    expect(out[tex + model.textures.particle + '.png']).toEqual(second);
    expect(decodePngToRgbaSync(out[singleCommand + '_front_n.png'])?.rgba[0]).toBe(144);
    expect(out[singleCommand + '_conditional.png']).toBeUndefined();
    expect(report.details.some(d => d.outputPath === path && d.status === 'converted' && d.warning && d.reason?.includes('north'))).toBe(true);
    expect(report.details.some(d => d.filename === base + '_conditional.png' && d.status === 'skipped' && d.warning)).toBe(true);
  }
});

it('uses the 1.8 built-in texture for missing faces and keeps an explicitly supplied legacy block untouched', async () => {
  const src = tex + 'block/command_block';
  const modelPath = block + 'command_block.json';
  const files = { [src + '_front.png']: first, [tex + 'block/stone.png']: second };
  const { out, report } = await run('26.4.0','1.8.0',files,{enableModelConversion:true});
  const projected = read(out[modelPath]);
  expect(projected.textures.south).toBe('blocks/command_block');
  expect(projected.textures.north).toBe('blocks/command_block_front');
  expect(out[singleCommand + '.png']).toBeUndefined();
  expect(report.details.some(d => d.outputPath === modelPath && d.reason?.includes('missing'))).toBe(true);
  for (const mode of [undefined, false, true]) {
    const { out } = await run('26.4.0', '1.8.0', {
      ...files, ...(mode && { [singleCommand + '.png']: second }),
    }, { enableModelConversion: mode });
    expect(out[modelPath]).toBeUndefined();
    if (mode) expect(out[singleCommand + '.png']).toEqual(second);
  }
});

it('does not synthesize a Java 1.8 command model for a different block or source geometry', async () => {
  const src = tex + 'block/command_block';
  for (const fixture of [
    { [src + '_conditional.png']: first },
    { [tex + 'block/chain_command_block_front.png']: first },
    { [tex + 'block/repeating_command_block_side.png']: second },
    { [src + '_front_n.png']: first },
    { [src + '_front.png']: first, [block + 'cube_directional.json']: json({ elements: [] }) },
  ]) {
    const { out } = await run('26.4.0', '1.8.0', { [tex + 'block/stone.png']: second, ...fixture }, { enableModelConversion: true });
    expect(out[block + 'command_block.json']).toBeUndefined();
  }
});

it.each(['26.4.0','BE:1.26.70'])('does not bind a damaged or non-square frame as a command block on Java 1.8 from %s', async source => {
  const w = source.startsWith('BE:') ? blocks : tex + 'block/';
  const name = w + 'command_block_front.png';
  for (const bytes of [strToU8('missing data'), image(16, 12, 13), image(16, 30, 24)]) {
    const { out, report } = await run(source, '1.8.0', { [w+'stone.png']: first, [name]: bytes }, { enableModelConversion: true });
    expect(out[block + 'command_block.json']).toBeUndefined();
    expect(out[singleCommand + '_front.png']).toBeUndefined();
    expect(report.details.some(d => d.filename === name && d.status === 'skipped' && d.warning)).toBe(true);
  }
});

it('leaves detached command block frames and different-density maps out of the Java 1.8 model', async () => {
  const stem = tex + 'block/command_block_front';
  for (const files of [
    { [stem + '.png']: commandSheet },
    { [stem + '.png']: commandSheet, [stem + '.png.mcmeta']: json({animation:{frames:[3]}}) },
  ]) {
    const { out } = await run('26.4.0', '1.8.0', { [tex + 'block/stone.png']: first, ...files }, { enableModelConversion: true });
    expect(out[block + 'command_block.json']).toBeUndefined();
  }
  const { out, report } = await run('26.4.0', '1.8.0', {
    [stem + '.png']: first, [stem + '_n.png']: image(32,32,44),
  }, { enableModelConversion: true, enablePbrConversion: true });
  expect(out[singleCommand + '_front.png']).toEqual(first);
  expect(out[singleCommand + '_front_n.png']).toBeUndefined();
  expect(report.details.some(d => d.filename === stem + '_n.png' && d.status === 'skipped' && d.warning)).toBe(true);
});

it.each([true, false])('bases the Java 1.8 block on the active Bedrock material, including validation (reverse=%s)', async reverse => {
  const front = blocks + 'command_block_front.png';
  const folder = 'subpacks/large/';
  for (const good of [true, false]) {
    const bad = image(16, 9, 39);
    const { out } = await run('BE:1.26.70', '1.8.0', {
      'manifest.json': json({ format_version: 2, header: { min_engine_version: [1,26,70] },
        modules: [{ type: 'resources' }], subpacks: [{ folder_name:'large', name:'Large' }] }),
      [blocks + 'stone.png']: first, [front]: good ? bad : second,
      [folder + front]: good ? first : bad, [folder + blocks + 'dirt.png']: second,
      ['subpacks/inactive/' + front]: second,
    }, { enableModelConversion: true }, reverse);
    expect(!!out[block + 'command_block.json']).toBe(good);
    expect(out[singleCommand + '_front.png']).toEqual(good ? first : undefined);
  }
});

it('distinguishes missing Java 1.8 states from an active command face', async () => {
  for (const source of ['BE:1.26.70', '26.4.0']) {
    const p = source.startsWith('BE:') ? blocks : tex + 'block/';
    const role = p + 'command_block_conditional.png';
    const { out, report } = await run(source, '1.8.0', {
      [p + 'command_block_back.png']: first, [role]: second,
    }, { enableModelConversion: true });
    expect(out['packbridge-originals/' + role]).toEqual(second);
    expect(report.details.some(d => d.filename === role && d.status === 'skipped' && d.warning && d.reason?.includes('conditional'))).toBe(true);
  }
});

it.each([true,false])('checks the selected Java 1.8 command color alias with PBR=%s', async pbr => {
  const front = blocks + 'command_block_front';
  const custom = blocks + 'color.png';
  for (const reverse of [true, false]) {
    const { out, report } = await run('BE:1.26.70', '1.8.0', {
      [blocks + 'stone.png']: first, [custom]: image(16, 12, 42),
      [front + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'color' } }),
    }, { enableModelConversion: true, enablePbrConversion: pbr }, reverse);
    expect(out[block + 'command_block.json']).toBeUndefined();
    expect(out[singleCommand + '_front.png']).toBeUndefined();
    expect(report.details.some(d => d.status === 'skipped' && d.warning && d.filename.includes('command_block'))).toBe(true);
  }
});

it('does not animate a static Java 1.8 command face with out-of-range frames', async () => {
  const imageName = tex + 'block/command_block_front.png';
  const { out, report } = await run('26.4.0', '1.8.0', {
    [imageName]: first, [imageName + '.mcmeta']: json({ animation: {frames:[1]} }),
  }, { enableModelConversion: true });
  expect(out[singleCommand + '_front.png']).toEqual(first);
  expect(out[singleCommand + '_front.png.mcmeta']).toBeUndefined();
  expect(report.details.some(d => d.filename === imageName + '.mcmeta' && d.status === 'skipped' && d.warning)).toBe(true);
});

it.each(['1.9.0', '1.12.2', '26.4.0'])('does not animate a tall static command face or its PBR in Java %s', async target => {
  const path = blocks + 'command_block_front_mipmap';
  const { out, report } = await run('BE:1.21.50', target, {
    [path + '.png']: commandSheet, [path + '_normal.png']: commandSheet, [path + '_mer.png']: commandSheet,
  }, { enablePbrConversion: true });
  const dest = tex + (target === '26.4.0' ? 'block/' : 'blocks/') + 'command_block_front';
  for (const suffix of ['.png', '_n.png', '_s.png']) {
    expect(out[dest + suffix]).toBeDefined();
    expect(out[dest + suffix + '.mcmeta']).toBeUndefined();
  }
  expect(report.details.some(d => d.warning && /static/i.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('keeps timing per color and PBR role on a shared strip (reverse=%s)', async reverse => {
  const path = blocks + 'pulse';
  for (const moving of [false, true]) {
    const entries = [commandTile(path, 'command_block_front'),
      { ...commandTile(path, 'command_block_back'), ticks_per_frame: 11, frames: [1, 0] }];
    if (moving) entries.push({ ...commandTile(path, 'piston_side'), ticks_per_frame: 3, frames: [0, 2] });
    const { out, report } = await run('BE:1.21.50', '26.4.0', {
      [path + '.png']: commandSheet, [path + '_normal.png']: commandSheet, [path + '_mer.png']: commandSheet,
      [terrain]: data({ piston_side: { textures: path } }), [commandBook]: json(reverse ? entries.reverse() : entries),
    }, { enablePbrConversion: true }, reverse);
    for (const id of ['piston_side', 'command_block_front', 'command_block_back']) {
      const tile = entries.find(e => e.atlas_tile === id);
      for (const suffix of ['.png', '_n.png', '_s.png']) {
        const dest = tex + 'block/' + id + suffix;
        expect(out[dest]).toBeDefined();
        const meta = out[dest + '.mcmeta'];
        if (tile) expect(read(meta).animation).toEqual({ frametime: tile.ticks_per_frame, frames: tile.frames, interpolate: true });
        else expect(meta).toBeUndefined();
      }
    }
    expect(report.convertedCount).toBe(report.details.filter(d => d.status === 'converted').length);
  }
});

it.each([false, true])('reports static and missing roles on the actual texture-set color (PBR=%s)', async enablePbrConversion => {
  const path = blocks + 'vivid';
  const set = json({ 'minecraft:texture_set': { color: 'blue' } });
  const color = blocks + 'blue.png';
  const options = { enablePbrConversion, enableModelConversion: false };
  const partial = await run('BE:1.21.50', '1.8.0', {
    [terrain]: data({ piston_side: { textures: path } }), [commandBook]: json([commandTile(path, 'command_block_front')]),
    [path + '.texture_set.json']: set, [color]: commandSheet,
  }, options);
  expect(partial.out[tex + 'blocks/piston_side.png']).toEqual(commandSheet);
  expect(partial.out[tex + 'blocks/piston_side.png.mcmeta']).toBeUndefined();
  expect(partial.report.details.some(d => d.warning && /Missing target: command_block_front/.test(d.reason ?? ''))).toBe(true);
  const still = await run('BE:1.21.50', '26.4.0', {
    [blocks + 'command_block_front_mipmap.texture_set.json']: set, [color]: first,
  }, options);
  expect(still.report.details.some(d => d.filename === color && d.warning && /static/i.test(d.reason ?? ''))).toBe(true);
});

it('retains the shared alias warning as well as the static limitation', async () => {
  const { out, report } = await run('BE:1.21.50', '26.4.0', {
    [terrain]: data({ command_block_front: { textures: blocks + 'stone' } }), [blocks + 'stone.png']: first,
  });
  expect(out[tex + 'block/stone.png']).toEqual(first);
  const messages = report.details.filter(d => d.warning).map(d => d.reason).join(' ');
  expect(messages).toMatch(/shared/i);
  expect(messages).toMatch(/static/i);
});

const cmdRoles = ['command_block_front', 'command_block_back', 'command_block_side', 'command_block_conditional'];
it.each([false, true])('binds all command tiles to the same physical face regardless of its name (reverse=%s)', async reverse => {
  for (const name of [...cmdRoles, 'sheet']) {
    const path = blocks + name;
    const entries = cmdRoles.map((id, i) => ({
      ...commandTile(path, i === 3 ? id + '_side' : id), ticks_per_frame: i + 4,
    }));
    const { out } = await run('BE:1.21.50', '26.4.0', {
      [path + '.png']: commandSheet, [path + '_normal.png']: commandSheet,
      [commandBook]: json(reverse ? entries.reverse() : entries),
    }, { enablePbrConversion: true }, reverse);
    for (const [i, id] of cmdRoles.entries()) {
      const dest = tex + 'block/' + id;
      expect(out[dest + '.png'], name + ' → ' + id).toEqual(commandSheet);
      for (const suffix of ['.png', '_n.png']) {
        expect(read(out[dest + suffix + '.mcmeta']).animation.frametime).toBe(i + 4);
      }
    }
  }
});

it.each([false, true])('shares a command key including aliases and inherited vanilla references (reverse=%s)', async reverse => {
  for (const key of ['command_block_back', 'selection']) {
    const path = blocks + 'command_block_back';
    const { out } = await run('BE:1.21.50', '26.4.0', {
      [path + '.png']: commandSheet,
      'blocks.json': json({ command_block: { textures: key } }),
      ...(key === 'selection' ? { [terrain]: data({ selection: { textures: { path } } }) } : {}),
    }, {}, reverse);
    for (const id of cmdRoles) {
      const dest = tex + 'block/' + id;
      expect(out[dest + '.png'], key + ' → ' + id).toEqual(commandSheet);
      expect(!!out[dest + '.png.mcmeta']).toBe(key === 'command_block_back');
    }
  }
});

it.each([false, true])('resolves individual, side and default face entries before choosing a file (reverse=%s)', async reverse => {
  const { out } = await run('BE:1.21.50', '26.4.0', {
    'blocks.json': json({
      command_block: { textures: { '*': 'caps', side: 'walls', north: 'single' } },
      'minecraft:stonecutter_block': { textures: { side: 'walls', '*': 'caps' } },
    }),
    [terrain]: data({ caps: { textures: blocks + 'caps' }, walls: { textures: blocks + 'walls' },
      single: { textures: blocks + 'single' } }),
    [blocks + 'command_block_side.png']: first, [station + 'side.png']: first,
    [blocks + 'caps.png']: first, [blocks + 'walls.png']: second, [blocks + 'single.png']: image(16, 16, 53),
  }, {}, reverse);
  for (const id of ['command_block_side', 'command_block_back', 'stonecutter_side', 'stonecutter_saw']) {
    expect(out[tex + 'block/' + id + '.png'], id).toEqual(second);
  }
  for (const id of ['command_block_conditional', 'stonecutter_top', 'stonecutter_bottom']) {
    expect(out[tex + 'block/' + id + '.png'], id).toEqual(first);
  }
  expect(out[tex + 'block/command_block_front.png']).toEqual(image(16, 16, 53));
  expect(out[tex + 'block/walls.png']).toBeUndefined();
});

it('does not silently lose different east and west overrides when no default image exists', async () => {
  const { out, report } = await run('BE:1.21.50', '26.4.0', {
    'blocks.json': json({ command_block: { textures: { east: 'stone', west: 'dirt' } } }),
    [blocks + 'stone.png']: first, [blocks + 'dirt.png']: second,
  });
  expect(out[tex + 'block/stone.png']).toEqual(first);
  expect(out[tex + 'block/dirt.png']).toEqual(second);
  expect(out[tex + 'block/command_block_side.png']).toBeUndefined();
  expect(report.details.some(d => d.filename === 'blocks.json' && d.warning &&
    /command_block.*east.*west/.test(d.reason ?? ''))).toBe(true);
});

it.each([false, true])('does not discard a stonecutter and piston sharing one atlas material (reverse=%s)', async reverse => {
  const src = blocks + 'mill';
  for (const target of ['26.4.0', '1.12.2']) {
    const { out, report } = await run('BE:1.21.50', target, {
      [terrain]: data({ stonecutter2_top: { textures: src }, piston_side: { textures: src } }),
      [src + '.png']: second, [src + '_normal.png']: first,
    }, { enablePbrConversion: true }, reverse);
    const early = target === '1.12.2';
    const base = tex + (early ? 'blocks/' : 'block/');
    expect(out[base + 'piston_side.png']).toEqual(second);
    expect(decodePngToRgbaSync(out[base + 'piston_side_n.png'])?.rgba[0]).toBe(81);
    if (early) {
      expect(out[base + 'stonecutter_top.png']).toBeUndefined();
      expect(report.details.some(d => d.warning && /stonecutter/.test(d.reason ?? ''))).toBe(true);
    } else {
      expect(out[cutter + 'top.png']).toEqual(second);
      expect(out[cutter + 'top_n.png']).toEqual(out[base + 'piston_side_n.png']);
    }
  }
});

it.each(['1.16.0', '1.17.0', '1.21.40', '1.26.71'])('holds unverified egg inputs from %s instead of selecting a name', async src => {
  const [, old, modern] = eggRoles[0];
  for (const reverse of [false, true]) {
    const paths = [old + '.png', modern + '.png', modern + '_normal.png'];
    const { out, report } = await run('BE:' + src, '26.4.0', {
      [paths[0]]: first, [paths[1]]: second, [paths[2]]: first, [icons + 'stick.png']: first,
    }, { enablePbrConversion: true }, reverse);
    expect(out[tex + 'item/stick.png']).toEqual(first);
    expect(Object.keys(out).filter(p => p.startsWith(tex) && /egg/.test(p))).toEqual([]);
    for (const path of paths) {
      expect(report.details.filter(d => d.filename === path)).toMatchObject([
        { status: 'skipped', warning: true, reason: expect.stringMatching(/spawn egg/) },
      ]);
      expect(out['packbridge-originals/' + path]).toBeDefined();
    }
  }
});

it('requires a known egg source or an explicit supported selection and never hides a known trader', async () => {
  const files = { [icons + 'egg_bee.png']: first, [icons + 'egg_wanderingtrader.png']: second, [blocks + 'stone.png']: second };
  const bee = tex + 'item/bee_spawn_egg.png', trader = tex + 'item/wandering_trader_spawn_egg.png';
  const unknown = await run('BE:1.21.40', '1.21.5', files, { sourceBedrockVersionId: undefined });
  expect(unknown.out[bee]).toBeUndefined();
  expect(unknown.out[trader]).toBeUndefined();
  const named = await run('BE:1.21.40', '1.21.5', files, { sourceBedrockVersionId: '1.21.50' });
  expect(named.out[bee]).toEqual(first);
  expect(named.out[trader]).toEqual(second);
  const older = await run('BE:1.16.0', '1.21.5', files);
  expect(older.out[bee]).toBeUndefined();
  expect(older.out[trader]).toEqual(second);
  const broken = await run('BE:1.21.50', '1.21.5', { ...files, [catalog]: json({ texture_data: [] }) });
  expect(broken.out[bee]).toBeUndefined();
  expect(broken.out[trader]).toBeUndefined();
});

it.each([
  { sound: 'glass' }, { textures: slabDown }, { textures: { side: 'marble' } },
  { textures: { '*': slabDown, up: 'top' } },
])('splits the quartz slab after a partial or all-face override %j', async attrs => {
  const privateTile = 'packbridge_quartz_slab_bottom';
  const { out } = await run('BE:1.21.0', 'BE:1.21.50', {
    'blocks.json': json({ quartz_slab: attrs, quartz_double_slab: { textures: slabDown } }),
    [quartzBottom + '.png']: first, [quartzTop + '.png']: second,
  });
  const table = read(out[terrain]).texture_data, defs = read(out['blocks.json']);
  expect(table[privateTile].textures).toBe(quartzBottom);
  expect(table[slabDown]).toBeUndefined();
  expect(defs.quartz_double_slab.textures).toBe(slabDown);
  const single = defs.quartz_slab;
  if (attrs.sound) expect(single.sound).toBe('glass');
  if (attrs.textures === slabDown) expect(single.textures).toBe(privateTile);
  else if (attrs.textures && typeof attrs.textures === 'object' && '*' in attrs.textures) expect(single.textures).toEqual({ '*': privateTile, up: 'top' });
  else {
    const side = typeof attrs.textures === 'object' && 'side' in attrs.textures ? attrs.textures.side : 'quartz_slab_side';
    expect(single.textures).toMatchObject({ up: 'quartz_slab_top', side, down: privateTile });
  }
});

it('does not guess quartz faces for a malformed block or an unresolved custom tile', async () => {
  for (const textures of [null, ['multiple'], 'mine', { down: 'missing' }]) {
    const file = json({ quartz_slab: { textures } });
    const { out, report } = await run('BE:1.21.0', 'BE:1.21.50', { 'blocks.json': file, [quartzBottom + '.png']: first });
    expect(out['blocks.json']).toEqual(file);
    expect(out[terrain]).toBeUndefined();
    expect(report.details.some(d => d.filename === 'blocks.json' && d.warning && /quartz/.test(d.reason ?? ''))).toBe(true);
  }
});

it('binds a mangrove terrain alias through a local texture set without publishing the alias as the sign', async () => {
  const stem = 'textures/entity/sign_paint';
  const files = {
    [mangroveSign + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'sign_paint.png', normal: 'mangrove_sign_normal' } }),
    [stem + '.png']: image(64, 32, 43), [mangroveSign + '_normal.png']: image(64, 32, 94),
    [mangroveWood + '.png']: second,
  };
  for (const reverse of [false, true]) {
    const { out, report } = await run('BE:1.19.0', 'BE:1.20.0', files, { enablePbrConversion: true }, reverse);
    for (const [path, bytes] of Object.entries(files)) expect(out[path]).toEqual(bytes);
    const id = read(out['blocks.json'])[wall].textures;
    expect(read(out[terrain]).texture_data[id].textures).toBe(mangroveSign);
    expect(report.details.some(d => /Missing mangrove/.test(d.reason ?? ''))).toBe(false);
  }
});

it.each([{ path: mangroveSign }, mangroveSign + '.png'])('validates explicit mangrove paths %j without a false color warning', async ref => {
  const original = data({ mangrove_sign: { textures: ref } });
  const { out, report } = await run('BE:1.19.0', 'BE:1.20.0', { ...signMaterial, [terrain]: original });
  expect(out[terrain]).toEqual(original);
  const warning = report.details.find(d => d.filename === terrain && d.warning)?.reason;
  expect(warning).toMatch(/hanging sign/);
  expect(warning).not.toMatch(/Unverified/);
});

it('warns instead of publishing a mangrove material whose explicit color is missing', async () => {
  const { out, report } = await run('BE:1.19.0', 'BE:1.20.0', {
    ...signMaterial,
    [mangroveSign + '.texture_set.json']: json({ 'minecraft:texture_set': { color: 'missing' } }),
  });
  expect(out[terrain]).toBeUndefined();
  expect(out[mangroveSign + '.png']).toEqual(signMaterial[mangroveSign + '.png']);
  expect(report.details.some(d => d.warning && /Missing mangrove/.test(d.reason ?? ''))).toBe(true);
});

it('changes only the slab faces that actually use the old underside key', async () => {
  const override = { down: 'alternate', up: slabDown, side: 'marble' };
  const { out } = await run('BE:1.21.0', 'BE:1.21.50', {
    'blocks.json': json({ quartz_slab: { textures: override } }),
    [terrain]: data({ alternate: { textures: quartzTop } }),
    [quartzTop + '.png']: second, [quartzBottom + '.png']: first,
  });
  const block = read(out['blocks.json']).quartz_slab;
  expect(block.textures).toEqual({ ...override, up: 'packbridge_quartz_slab_bottom' });
  expect(read(out[terrain]).texture_data[block.textures.up]?.textures).toBe(quartzBottom);
});

it.each(['1.12.0', '1.14.0', '1.16.0', '1.17.0', '1.20.0', '1.26.70'])('gates Java LabPBR by the target Bedrock texture set format in %s', async target => {
  const src = tex + 'block/stone', dst = blocks + 'stone';
  const supported = ['1.17.0', '1.20.0', '1.26.70'].includes(target);
  const aux = { [src + '_n.png']: second, [src + '_s.png']: first, [src + '_n.png.mcmeta']: frame };
  const files = { [src + '.png']: first, ...aux };
  for (const reverse of [true, false]) {
    const { out, report } = await run('1.21.5', 'BE:' + target, files, { enablePbrConversion: true }, reverse);
    expect(out[dst + '.png']).toEqual(first);
    const list = read(out['textures/textures_list.json']);
    expect(list).toEqual(Object.keys(out).filter(p => /^textures\/.*\.(png|tga)$/.test(p)).sort());
    expect(read(out['manifest.json']).capabilities).toEqual(supported ? ['raytraced'] : undefined);
    if (supported) {
      expect(decodePngToRgbaSync(out[dst + '_normal.png'])!.rgba[0]).toBe(144);
      expect(out[dst + '_mer.png']).toBeDefined();
      expect(read(out[dst + '.texture_set.json'])['minecraft:texture_set']).toMatchObject({
        color: 'stone', normal: 'stone_normal', metalness_emissive_roughness: 'stone_mer',
      });
    } else {
      expect(Object.keys(out).filter(p => p.startsWith(dst))).toEqual([dst + '.png']);
      for (const [path, bytes] of Object.entries(aux)) {
        expect(out['packbridge-originals/' + path]).toEqual(bytes);
        expect(report.details.filter(d => d.filename === path)).toEqual([
          expect.objectContaining({ status: 'skipped', warning: true, reason: expect.stringContaining('1.16.100') }),
        ]);
      }
    }
    const off = await run('1.21.5', 'BE:' + target, files, { enablePbrConversion: false }, reverse);
    expect(off.out[dst + '.png']).toEqual(first);
    expect(off.out[dst + '.texture_set.json']).toBeUndefined();
  }
});

// These are atlas keys, not filenames. Exercise the physical image and its consumer.
const linkedSprites = [
  ['item/dragon_breath', 'dragon_breath', 'items/dragons_breath'],
  ['item/nautilus_shell', 'nautilus_shell', 'items/nautilus'],
  ['block/fletching_table_top', 'fletching_table_top', 'blocks/fletcher_table_top'],
  ['block/fletching_table_front', 'fletching_table_side1', 'blocks/fletcher_table_side1'],
  ['block/fletching_table_side', 'fletching_table_side2', 'blocks/fletcher_table_side2'],
  ['block/campfire_fire', 'campfire_fire', 'blocks/campfire'],
] as const;

it.each(['1.12.0', '1.14.0', '1.26.70'])('binds linked sprites to their physical Bedrock %s atlas names', async version => {
  const files: Files = {};
  linkedSprites.forEach(([name], i) => { files[tex + name + '.png'] = image(16, i === 5 ? 48 : 16, 71 + i); });
  files[tex + 'block/campfire_fire.png.mcmeta'] = frame;
  const { out } = await run('26.4.0', 'BE:' + version, files);
  for (const [je, tile, stem] of linkedSprites) {
    const src = tex + je + '.png', dest = 'textures/' + stem;
    expect(read(out[je.startsWith('item/') ? catalog : terrain]).texture_data[tile]?.textures).toBe(dest);
    expect(out[dest + '.png']).toEqual(files[src]);
  }
  expect(read(out[commandBook])).toContainEqual(expect.objectContaining({
    atlas_tile: 'campfire_fire', flipbook_texture: blocks + 'campfire', ticks_per_frame: 3,
  }));
});

it.each([false, true])('resolves linked sprite aliases before dormant files and flipbooks, reverse=%s', async reverse => {
  const items: Record<string, unknown> = {}, tiles: Record<string, unknown> = {}, files: Files = {};
  const flame = blocks + 'my_fire';
  for (const [i, [je, tile, stem]] of linkedSprites.entries()) {
    const isItem = je.startsWith('item/'), alias = i === 5 ? flame : (isItem ? icons : blocks) + 'paint_' + i;
    (isItem ? items : tiles)[tile] = { textures: { path: alias + '.png' } };
    files[alias + '.png'] = image(16, i === 5 ? 48 : 16, 44 + i);
    files['textures/' + stem + '.png'] = first;
  }
  files[catalog] = data(items);
  files[terrain] = data(tiles);
  files[commandBook] = json([{ atlas_tile: 'campfire_fire', flipbook_texture: flame, ticks_per_frame: 9, frames: [1, 0, 2] }]);
  const { out, report } = await run('BE:1.21.50', '26.4.0', files, {}, reverse);
  for (const [i, [je, , stem]] of linkedSprites.entries()) {
    expect(out[tex + je + '.png']).toEqual(image(16, i === 5 ? 48 : 16, 44 + i));
    expect(report.details.some(d => d.filename === 'textures/' + stem + '.png' && d.status === 'skipped' && d.warning)).toBe(true);
  }
  expect(read(out[tex + 'block/campfire_fire.png.mcmeta']).animation).toMatchObject({ frametime: 9, frames: [1, 0, 2] });
});

it('keeps shared linked items independent across the Java introduction boundary', async () => {
  const material = icons + 'opal', id = { textures: [material] };
  const files = { [catalog]: data({ dragon_breath: id, nautilus_shell: id }), [material + '.png']: first,
    [material + '_normal.png']: second };
  for (const target of ['1.12.2', '1.13.0']) {
    const { out, report } = await run('BE:1.26.70', target, files, { enablePbrConversion: true });
    const before = target === '1.12.2', dragon = tex + (before ? 'items/' : 'item/') + 'dragon_breath';
    expect(out[dragon + '.png']).toEqual(first);
    expect(out[dragon + '_n.png']).toBeDefined();
    if (before) {
      expect(Object.keys(out).some(n => n.includes('nautilus_shell'))).toBe(false);
      expect(report.details.some(d => d.warning && d.reason?.includes('nautilus_shell'))).toBe(true);
    } else {
      expect(out[tex + 'item/nautilus_shell.png']).toEqual(first);
      expect(out[tex + 'item/nautilus_shell_n.png']).toEqual(out[dragon + '_n.png']);
    }
  }
});

it('keeps the linked table top and opposite axes distinct, even with a shared override', async () => {
  const alias = blocks + 'marker';
  const files = { [terrain]: data({ tile: { textures: alias } }), [alias + '.png']: first,
    [blocks + 'fletcher_table_top.png']: second,
    'blocks.json': json({ 'minecraft:fletching_table': { textures: { side: 'tile' } } }) };
  const { out } = await run('BE:1.26.50', '1.14.0', files);
  expect(out[tex + 'block/fletching_table_front.png']).toEqual(first);
  expect(out[tex + 'block/fletching_table_side.png']).toEqual(first);
  expect(out[tex + 'block/fletching_table_top.png']).toEqual(second);
});

it('does not reactivate a linked item or table face when its explicit override cannot be read', async () => {
  const files = {
    [catalog]: data({ dragon_breath: { textures: icons + 'absent' } }), [icons + 'dragons_breath.png']: first,
    [blocks + 'fletcher_table_side2.png']: second, [blocks + 'fletcher_table_top.png']: first,
    'blocks.json': json({ fletching_table: { textures: { east: 'left', west: 'right' } } }),
  };
  const { out, report } = await run('BE:1.20.50', '1.14.0', files);
  expect(out[tex + 'item/dragon_breath.png']).toBeUndefined();
  expect(out[tex + 'block/fletching_table_side.png']).toBeUndefined();
  expect(out[tex + 'block/fletching_table_top.png']).toEqual(first);
  for (const name of [catalog, 'blocks.json']) expect(report.details.some(d => d.filename === name && d.warning)).toBe(true);
});

it.each(['1.17.0', '1.26.71', '1.21.40'])('separates linked sprite source uncertainty from missing Java target roles in %s', async version => {
  const files = {
    [icons + 'nautilus.png']: first, [icons + 'dragons_breath.png']: second,
    [blocks + 'fletcher_table_side1.png']: first,
  };
  const { out, report } = await run('BE:' + version, '1.12.2', files, { sourceBedrockVersionId: undefined });
  expect(out[tex + 'items/dragon_breath.png']).toEqual(second);
  expect(report.details.find(d => d.filename === icons + 'dragons_breath.png')?.warning).toBe(true);
  for (const path of [icons + 'nautilus.png', blocks + 'fletcher_table_side1.png']) {
    const detail = report.details.find(d => d.filename === path);
    expect(detail?.status).toBe('skipped');
    expect(detail?.warning).toBe(true);
  }
  expect(Object.keys(out).filter(k => k.startsWith(tex) && !k.endsWith('/'))).toEqual([tex + 'items/dragon_breath.png']);
  expect(out['packbridge-originals/' + icons + 'nautilus.png']).toEqual(first);
  expect(out['packbridge-originals/' + blocks + 'fletcher_table_side1.png']).toEqual(first);
});

it('reports an unverified linked item target without pretending to know its vanilla atlas layout', async () => {
  const src = tex + 'item/dragon_breath.png';
  const { out, report } = await run('26.4.0', 'BE:1.26.71', { [src]: first });
  expect(out[icons + 'dragons_breath.png']).toEqual(first);
  expect(report.details.find(d => d.filename === src)?.warning).toBe(true);
});

it('does not let an invalid linked item table erase an unrelated valid table face', async () => {
  const { out, report } = await run('BE:1.21.50', '26.4.0', {
    [catalog]: data({ dragon_breath: { textures: [icons + 'first', icons + 'second'] } }),
    [icons + 'dragons_breath.png']: first, [terrain]: data({ fletching_table_side2: { textures: blocks + 'paint' } }),
    [blocks + 'paint.png']: second,
  });
  expect(out[tex + 'item/dragon_breath.png']).toBeUndefined();
  expect(out[tex + 'block/fletching_table_side.png']).toEqual(second);
  expect(report.details.find(d => d.filename === catalog)?.warning).toBe(true);
});

it('routes a texture-set-only linked sprite to its alias and never the unused normal', async () => {
  const use = icons + 'pearl', alt = icons + 'blue', old = icons + 'nautilus';
  const files = {
    [catalog]: data({ nautilus_shell: { textures: use } }), [alt + '.png']: first,
    [use + '.texture_set.json']: json({ format_version: '1.16.100', 'minecraft:texture_set': { color: 'blue', normal: 'scales' } }),
    [icons + 'scales.png']: image(16, 16, 127), [old + '.png']: second, [old + '_normal.png']: second,
  };
  for (const pbr of [true, false]) {
    const { out } = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: pbr }, !pbr);
    expect(out[tex + 'item/nautilus_shell.png']).toEqual(first);
    expect(!!out[tex + 'item/nautilus_shell_n.png']).toBe(pbr);
    expect(out[tex + 'item/blue.png']).toBeUndefined();
  }
});

it('preserves distinct linked overrides outside the Java atlas when one role cannot express them', async () => {
  const a = icons + 'a', b = icons + 'b', e = blocks + 'eastmark', w = blocks + 'westmark';
  const files: Files = { [catalog]: data({ dragon_breath: { textures: [a, b] } }), [a + '.png']: first, [b + '.png']: second,
    'blocks.json': json({ fletching_table: { textures: { east: 'tile1', west: 'tile2' } } }),
    [terrain]: data({ tile1: { textures: e }, tile2: { textures: w } }),
    [e + '.png']: first, [w + '.png']: second, [blocks + 'stone.png']: first };
  for (const reverse of [false, true]) {
    const { out, report } = await run('BE:1.26.70', '26.4.0', files, {}, reverse);
    for (const path of [a, b, e, w]) {
      expect(out['packbridge-originals/' + path + '.png']).toEqual(files[path + '.png']);
      expect(report.details.find(d => d.filename === path + '.png')?.warning).toBe(true);
    }
    expect(Object.keys(out).filter(k => k.startsWith(tex) && k.endsWith('.png'))).toEqual([tex + 'block/stone.png']);
  }
});

it('uses each linked table face by the selected vanilla tile, including swapped axes', async () => {
  const { out } = await run('BE:1.26.60', '26.4.0', {
    'blocks.json': json({ fletching_table: { textures: { north: 'fletching_table_side2', south: 'fletching_table_side2', side: 'fletching_table_side1' } } }),
    [blocks + 'fletcher_table_side1.png']: first, [blocks + 'fletcher_table_side2.png']: second,
  });
  expect(out[tex + 'block/fletching_table_front.png']).toEqual(second);
  expect(out[tex + 'block/fletching_table_side.png']).toEqual(first);
});

it('retains both missing item reasons using a single atlas warning', async () => {
  const { report } = await run('BE:1.26.70', '26.4.0', {
    [catalog]: data({ dragon_breath: { textures: icons + 'a' }, nautilus_shell: { textures: icons + 'b' } }),
    [blocks + 'stone.png']: first,
  });
  const reasons = report.details.filter(d => d.filename === catalog && d.warning);
  expect(reasons).toHaveLength(1);
  expect(reasons[0].reason).toContain('dragon_breath');
  expect(reasons[0].reason).toContain('nautilus_shell');
});

it('keeps the active shared sprite, but not an ambiguous campfire strip, on conflicting flipbooks', async () => {
  const a = blocks + 'hot', b = blocks + 'spark';
  const { out, report } = await run('BE:1.26.70', '26.4.0', {
    [commandBook]: json([a, b].map(flipbook_texture => ({ atlas_tile: 'campfire_fire', flipbook_texture, ticks_per_frame: 5 }))),
    [terrain]: data({ fletching_table_top: { textures: a } }), [a + '.png']: first, [b + '.png']: second,
    [blocks + 'campfire.png']: image(16, 48, 77),
  });
  expect(out[tex + 'block/fletching_table_top.png']).toEqual(first);
  expect(out[tex + 'block/campfire_fire.png']).toBeUndefined();
  expect(out['packbridge-originals/' + b + '.png']).toEqual(second);
  expect(report.details.find(d => d.filename === b + '.png')?.warning).toBe(true);
});

it('does not claim unverified item aliases as loose Java texture conversions', async () => {
  const a = icons + 'blue';
  const { out } = await run('BE:1.26.71', '26.4.0', {
    [catalog]: data({ nautilus_shell: { textures: a } }), [a + '.png']: first, [blocks + 'stone.png']: second,
  });
  expect(out['packbridge-originals/' + a + '.png']).toEqual(first);
  expect(out[tex + 'item/blue.png']).toBeUndefined();
  expect(out[tex + 'item/nautilus_shell.png']).toBeUndefined();
});

it('isolates both namespaced and bare fletching definitions when both specify a material', async () => {
  const a = blocks + 'alpha', b = blocks + 'bravo';
  const { out, report } = await run('BE:1.21.50', '26.4.0', {
    'blocks.json': json({ 'minecraft:fletching_table': { textures: 'left' }, fletching_table: { textures: 'right' } }),
    [terrain]: data({ left: { textures: a }, right: { textures: b } }),
    [a + '.png']: first, [b + '.png']: second, [blocks + 'stone.png']: first,
  });
  expect(report.details.find(d => d.filename === 'blocks.json')?.warning).toBe(true);
  for (const im of [a, b]) expect(out['packbridge-originals/' + im + '.png']).toBeDefined();
  expect(Object.keys(out).filter(k => k.startsWith(tex) && k.endsWith('.png'))).toEqual([tex + 'block/stone.png']);
});

it('isolates a missing piston override from a valid fletching face in the same terrain file', async () => {
  const { out } = await run('BE:1.21.50', '26.4.0', {
    [terrain]: data({ piston_side: { textures: blocks + 'absent' }, fletching_table_side2: { textures: blocks + 'left' } }),
    [blocks + 'left.png']: first, [blocks + 'stone.png']: second,
  });
  expect(out[tex + 'block/fletching_table_side.png']).toEqual(first);
});

it('isolates a missing unrelated atlas image from a valid fletching face in the same terrain file', async () => {
  const { out } = await run('BE:1.21.50', '26.4.0', {
    [terrain]: data({ grass_top: { textures: blocks + 'absent' }, fletching_table_side2: { textures: blocks + 'left' } }),
    [blocks + 'left.png']: first, [blocks + 'stone.png']: second,
  });
  expect(out[tex + 'block/fletching_table_side.png']).toEqual(first);
});

it('isolates an unresolved campfire from a valid table top when the flipbook document is invalid', async () => {
  const path = blocks + 'campfire.png';
  const { out, report } = await run('BE:1.21.50', '26.4.0', {
    [commandBook]: json({ not: 'a list' }), [path]: image(16, 48, 56), [blocks + 'fletcher_table_top.png']: first,
  });
  expect(out[tex + 'block/campfire_fire.png']).toBeUndefined();
  expect(out['packbridge-originals/' + path]).toBeDefined();
  expect(out[tex + 'block/fletching_table_top.png']).toEqual(first);
  expect(report.details.find(d => d.filename === path)?.warning).toBe(true);
});

it.each([true, false])('selects active fletching flipbooks per face before PBR and static defaults, fallback=%s', async fallback => {
  const a = blocks + 'anim_top', b = blocks + 'anim_shared';
  const tiles = linkedSprites.slice(2, 5);
  const timing = tiles.map(([, tile], i) => ({
    atlas_tile: tile, flipbook_texture: i ? b : a, ticks_per_frame: 3 + i, frames: [2, i, 0],
  }));
  const files: Files = {
    [commandBook]: json(timing), [a + '.png']: image(16, 48, 77), [b + '.png']: image(16, 48, 88),
    [b + '_normal.png']: image(16, 48, 117), [terrain]: data({ fletching_table_top: { textures: blocks + 'inactive' } }),
    [blocks + 'inactive.png']: first,
  };
  if (fallback) for (const [, , stem] of tiles) files['textures/' + stem + '.png'] = second;
  for (const reverse of [true, false]) {
    const { out, report } = await run('BE:1.26.70', '26.4.0', files, { enablePbrConversion: true }, reverse);
    for (const [i, [je, , stem]] of tiles.entries()) {
      const dest = tex + je;
      expect(out[dest + '.png']).toEqual(files[(i ? b : a) + '.png']);
      const animation = { frametime: 3 + i, frames: [2, i, 0] };
      expect(read(out[dest + '.png.mcmeta']).animation).toMatchObject(animation);
      if (i) expect(read(out[dest + '_n.png.mcmeta']).animation).toMatchObject(animation);
      if (fallback) expect(report.details.find(d => d.filename === 'textures/' + stem + '.png')?.status).toBe('skipped');
    }
    expect(out[tex + 'block/fletching_table_side_n.png']).toEqual(out[tex + 'block/fletching_table_front_n.png']);
  }
});

it('does not activate a static fletching fallback on an ambiguous or missing strip', async () => {
  const tile = 'fletching_table_top', stem = blocks + 'fletcher_table_top';
  for (const paths of [['absent'], ['one', 'two'], ['two', 'one']]) {
    const { out, report } = await run('BE:1.26.70', '26.4.0', {
      [commandBook]: json(paths.map(p => ({ atlas_tile: tile, flipbook_texture: blocks + p, ticks_per_frame: 2 }))),
      [stem + '.png']: first, [blocks + 'one.png']: first, [blocks + 'two.png']: second,
      [blocks + 'fletcher_table_side2.png']: second,
    });
    expect(out[tex + 'block/fletching_table_top.png']).toBeUndefined();
    expect(out[tex + 'block/fletching_table_side.png']).toEqual(second);
    expect(report.details.some(d => d.warning && d.reason?.includes(tile))).toBe(true);
  }
});

it('archives single-face fletching strips, their channels and idle defaults before Java 1.14', async () => {
  const tile = 'fletching_table_top', stem = blocks + 'fletcher_table_top';
  for (const strip of [blocks + 'anim_top', stem]) {
    const images: Files = {
      [stem + '.png']: first, [strip + '.png']: image(16, 48, 67),
      [strip + '_normal.png']: image(16, 48, 97), [strip + '_mer.png']: image(16, 48, 131),
    };
    const files = {
      [commandBook]: json([{ atlas_tile: tile, flipbook_texture: strip, ticks_per_frame: 7 }]),
      [blocks + 'stone.png']: second, ...images,
    };
    for (const reverse of [false, true]) {
      const { out, report } = await run('BE:1.26.70', reverse ? '1.13.0' : '1.12.2', files,
        { enablePbrConversion: reverse }, reverse);
      for (const [path, bytes] of Object.entries(images)) {
        expect(out['packbridge-originals/' + path], path).toEqual(bytes);
        expect(report.details.filter(d => d.filename === path)).toMatchObject([{ status: 'skipped', warning: true }]);
      }
      expect(Object.keys(out).filter(p => p.startsWith(tex) && !p.endsWith('/'))).toEqual([tex + (reverse ? 'block/' : 'blocks/') + 'stone.png']);
    }
    const { out } = await run('BE:1.26.70', '1.14.0', files, { enablePbrConversion: true });
    expect(out[tex + 'block/fletching_table_top.png']).toEqual(images[strip + '.png']);
    expect(read(out[tex + 'block/fletching_table_top_n.png.mcmeta']).animation.frametime).toBe(7);
  }
});

it('archives unbound particles and unsupported LabPBR maps at their physical layer paths', async () => {
  const bedrock = 'subpacks/hi/textures/blocks/straw_bed_particle.png';
  const dust = 'ov/' + tex + 'particle/straw_bed_particle.png';
  const map = 'ov/' + tex + 'block/stone_n.png';
  for (const reverse of [false, true]) {
    const fromBedrock = await run('BE:1.26.70', '26.4.0', {
      'manifest.json': json({ format_version: 2, header: { min_engine_version: [1, 26, 70] },
        modules: [{ type: 'resources' }], subpacks: [{ folder_name: 'hi', name: 'High' }] }),
      [bedrock]: second, 'textures/blocks/stone.png': first,
    }, {}, reverse);
    const files = {
      'pack.mcmeta': json({ pack: { pack_format: 55 }, overlays: { entries: [{ directory: 'ov', formats: 55 }] } }),
      [dust]: second, [map]: second, [tex + 'block/stone.png']: first,
    };
    const old = await run('1.21.5', 'BE:1.16.0', files, { enablePbrConversion: true }, reverse);
    const current = await run('1.21.5', 'BE:1.26.70', files, { enablePbrConversion: true }, reverse);
    expect(current.out['textures/blocks/stone_normal.png']).toBeDefined();
    for (const [result, name] of [[fromBedrock, bedrock], [old, dust], [old, map], [current, dust]] as const) {
      const dest = 'packbridge-originals/' + name;
      expect(result.report.details.filter(d => d.filename === name)).toMatchObject([
        { status: 'skipped', warning: true, outputPath: dest },
      ]);
      expect(result.out[dest]).toEqual(second);
      expect(result.out[dest.replace(/(?:subpacks\/hi|ov)\//, '')]).toBeUndefined();
    }
  }
});

it.each(['BE:1.26.70', '26.1.0'])('keeps inactive Java items/trident off the vanilla icon path for %s', async to => {
  const plural = tex + 'items/trident';
  const icon = tex + 'item/trident.png';
  const items = { [plural + '.png']: first, [plural + '.png.mcmeta']: frame, [plural + '_n.png']: second };
  const target = to.startsWith('BE:') ? 'textures/items/trident.png' : icon;
  for (const reverse of [false, true]) for (const both of [false, true]) {
    const files = { [tex + 'block/stone.png']: first, ...items, ...(both && { [icon]: second }) };
    const { report, out } = await run('1.21.5', to, files, { enablePbrConversion: true }, reverse);
    expect(out[target]).toEqual(both ? second : undefined);
    expect(out[target + '.mcmeta']).toBeUndefined();
    for (const [name, bytes] of Object.entries(items)) {
      expect(out['packbridge-originals/' + name]).toEqual(bytes);
      expect(report.details.find(d => d.filename === name)).toMatchObject({ status: 'skipped', warning: true });
    }
  }
});

it('keeps custom references to items/trident independent of the vanilla item/trident', async () => {
  const model = root + 'models/item/diamond_sword.json';
  const files = {
    [model]: json({ parent: 'item/generated', textures: { layer0: 'items/trident' } }),
    [tex + 'items/trident.png']: first,
    [tex + 'item/trident.png']: second,
    'assets/custom/textures/items/trident.png': first,
  };
  for (const to of ['1.21.5', '26.1.0']) {
    const { out } = await run('1.21.5', to, files);
    expect(read(out[model]).textures.layer0).toBe('items/trident');
    for (const [k, bytes] of Object.entries(files)) if (k.endsWith('.png')) expect(out[k]).toEqual(bytes);
  }
});

it('uses an inactive trident path only for a unique custom sprite when Java can load it', async () => {
  const art = tex + 'items/trident';
  const icon = image(32, 32, 205);
  for (const [from, atlas, active] of [
    ['1.19.0', '', true], ['1.19.3', '', false], ['1.19.3', 'blocks', true],
    ['1.21.11', 'items', true], ['26.4.0', 'items', true],
  ] as const) {
    const renamed = atlas === 'items';
    const layer0 = renamed ? 'item/blade' : 'items/trident';
    const pack: Files = {
      [item + 'diamond_sword.json']: json({ parent: 'item/handheld', textures: { layer0 } }),
      [tex + 'item/diamond_sword.png']: second, [tex + 'item/trident.png']: icon,
      [art + '.png']: first, [art + '_n.png']: second,
    };
    if (renamed) pack[root + 'items/diamond_sword.json'] = json(definition('minecraft:item/diamond_sword'));
    if (atlas) pack[root + 'atlases/' + atlas + '.json'] = json({ sources: [
      { type: 'single', resource: 'minecraft:items/trident', sprite: renamed ? layer0 : undefined },
    ] });
    for (const reverse of [false, true]) {
      const { out } = await run(from, '1.26.70', pack, { enablePbrConversion: true }, reverse);
      expect(out['textures/items/trident.png']).toEqual(icon);
      expect(out['textures/items/trident.texture_set.json']).toBeUndefined();
      expect(out['textures/items/diamond_sword.png']).toEqual(active ? first : second);
      if (active) expect(out['textures/items/diamond_sword.texture_set.json']).toBeDefined();
      else expect(out['packbridge-originals/' + art + '.png']).toEqual(first);
    }
  }
});

it('keeps ambiguous, filtered and shared custom trident sprites out of the active sword and icon', async () => {
  const old = tex + 'items/trident.png';
  const model = json({ parent: 'item/handheld', textures: { layer0: 'item/blade' } });
  const sprite = { type: 'single', resource: 'items/trident', sprite: 'item/blade' };
  for (const mode of ['filter', 'overlap', 'shared']) {
    const sources = mode === 'filter' ? [sprite, { type: 'filter', pattern: { path: 'item/blade' } }]
      : mode === 'overlap' ? [{ ...sprite, resource: 'item/other' }, sprite] : [sprite];
    const pack: Files = {
      [item + 'diamond_sword.json']: model, [tex + 'item/diamond_sword.png']: second,
      [root + 'atlases/blocks.json']: json({ sources }), [old]: first,
    };
    if (mode === 'shared') pack[item + 'iron_sword.json'] = model;
    for (const reverse of [false, true]) {
      const { out, report } = await run('1.19.3', '1.26.70', pack, {}, reverse);
      expect(out['textures/items/diamond_sword.png'], mode).toEqual(second);
      expect(out['textures/items/trident.png']).toBeUndefined();
      expect(out['packbridge-originals/' + old]).toEqual(first);
      expect(report.details.find(d => d.filename === item + 'diamond_sword.json')?.warning).toBe(true);
    }
  }
});
