import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { applySoundUpdate, buildSoundMappings, getPrismarineLanguageMappings, updateMappings } from './generate_mappings.ts';

const dirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function fixture(last: Record<string, unknown> = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'packbridge-update-'));
  dirs.push(root);
  const mappingsDir = path.join(root, 'mappings');
  const first = path.join(mappingsDir, '1.21.4_to_1.21.50.json');
  const baseMappingPath = path.join(root, 'mappings.json');
  await fs.mkdir(mappingsDir);
  const empty = { java_to_bedrock: {}, bedrock_to_java: {} };
  await fs.writeFile(first, JSON.stringify(empty));
  await fs.writeFile(baseMappingPath, JSON.stringify({ ...empty, ...last }));
  const snapshot = async () => Promise.all([
    fs.readFile(first, 'utf8'), fs.readFile(baseMappingPath, 'utf8'),
    fs.readdir(root), fs.readdir(mappingsDir),
  ]);
  return { options: { mappingsDir, baseMappingPath, texturesOnly: true }, snapshot };
}

it('keeps the standalone Bedrock bottle mapping separate from the egg when regenerating sounds', () => {
  const tables = buildSoundMappings({
    'entity.experience_bottle.throw': 'entity.egg.throw',
    'entity.egg.throw': 'entity.egg.throw',
  });
  expect(tables.java_to_bedrock['entity.experience_bottle.throw']).toBe('random.bow');
  expect(tables.bedrock_to_java['entity.egg.throw']).toBe('entity.egg.throw');
  expect(tables.bedrock_to_java['random.bow']).toBe('entity.arrow.shoot');
});

it('does not replace vanilla events with optional Geyser resource-pack identifiers', () => {
  const tables = buildSoundMappings({
    'block.bell.resonate': 'geyseropt:block.bell.resonate',
    'entity.unknown': 'geyseropt:entity.unknown',
    'entity.egg.throw': 'entity.egg.throw',
  });
  expect(tables.java_to_bedrock['block.bell.resonate']).toBe('block.bell.hit');
  expect(tables.java_to_bedrock).not.toHaveProperty(['entity.unknown']);
  expect(Object.keys(tables.bedrock_to_java).some(k => k.startsWith('geyseropt:'))).toBe(false);
});

it.each(['minRetentionNumerator', 'minRetentionDenominator'])('rejects explicit null for %s', async key => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  await expect(updateMappings({ ...options, [key]: null })).rejects.toThrow(/Invalid retention fraction/);
  expect(await snapshot()).toEqual(before);
});

it.each([
  { java_to_bedrock: { 'assets/textures/block/test.png': null } },
  { java_to_bedrock: null }, { java_to_bedrock: [] }, { bedrock_to_java: [] },
])('rejects malformed texture tables before replacing any file (%j)', async invalid => {
  const { options, snapshot } = await fixture(invalid);
  const before = await snapshot();
  await expect(updateMappings(options)).rejects.toThrow(/texture/i);
  expect(await snapshot()).toEqual(before);
});

it('restores earlier files if the final mapping cannot be installed', async () => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  const rename = fs.rename.bind(fs);
  const installed: string[] = [];
  vi.spyOn(fs, 'rename').mockImplementation(async (src, dst) => {
    if (dst === options.baseMappingPath) throw new Error('synthetic install failure');
    await rename(src, dst);
    installed.push(String(dst));
  });
  await expect(updateMappings(options)).rejects.toThrow('synthetic install failure');
  expect(installed.some(p => p.endsWith('1.21.4_to_1.21.50.json'))).toBe(true);
  expect(await snapshot()).toEqual(before);
});

it('leaves every file intact if staging the final mapping fails', async () => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  const write = fs.writeFile.bind(fs);
  let writes = 0;
  vi.spyOn(fs, 'writeFile').mockImplementation(async (...args) => {
    if (++writes === 2) throw new Error('synthetic write failure');
    await write(...args);
  });
  await expect(updateMappings(options)).rejects.toThrow('synthetic write failure');
  expect(await snapshot()).toEqual(before);
});

it('keeps an existing reverse selection even when forward aliases are reordered', async () => {
  const a = 'assets/textures/block/custom_a.png';
  const z = 'assets/textures/block/custom_z.png';
  const shared = 'textures/blocks/custom_shared.png';
  for (const [keys, previous, expected] of [
    [[z, a], a, a],
    [[a, z], z, z],
    [[z, a], '', a],
    [[a, z], '', a],
  ] as const) {
    const { options } = await fixture({
      java_to_bedrock: Object.fromEntries(keys.map(k => [k, shared])),
      bedrock_to_java: previous ? { [shared]: previous } : {},
    });
    await updateMappings(options);
    const output = JSON.parse(await fs.readFile(options.baseMappingPath, 'utf8'));
    expect(output.bedrock_to_java[shared]).toBe(expected);
  }
});

it('requires review before discarding an unregistered reverse-only mapping', async () => {
  const custom = 'textures/blocks/custom_private.png';
  const { options, snapshot } = await fixture({
    bedrock_to_java: { [custom]: 'assets/textures/block/custom_private.png' },
  });
  const before = await snapshot();
  await expect(updateMappings(options)).rejects.toThrow(/custom_private.*B2J_ONLY_OVERRIDES/);
  expect(await snapshot()).toEqual(before);
});

it('retains reviewed reverse sound aliases without accepting arbitrary removed events', async () => {
  const fields = {
    sounds_java_to_bedrock: { 'block.note_block.imitate.creeper': 'random.fuse' },
    sounds_bedrock_to_java: {
      'note.creeper': 'block.note_block.imitate.creeper',
      'probe.obsolete': 'probe.invalid',
    },
  };
  const { options } = await fixture(fields);
  await fs.writeFile(path.join(options.mappingsDir, '1.21.4_to_1.21.50.json'), JSON.stringify(fields));
  const flags = { ...options, texturesOnly: false, soundsOnly: true };
  await updateMappings(flags);
  const first = await fs.readFile(options.baseMappingPath, 'utf8');
  const output = JSON.parse(first).sounds_bedrock_to_java;
  expect(output['note.creeper']).toBe('block.note_block.imitate.creeper');
  expect(output['probe.obsolete']).toBeUndefined();
  await updateMappings(flags);
  expect(await fs.readFile(options.baseMappingPath, 'utf8')).toBe(first);
});

it('keeps cross-version targets on reviewed input pairs and still accepts new reverse events', () => {
  const upstream = buildSoundMappings({
    'block.tuff.break': 'block.tuff.break',
    'block.wool.place': 'place.cloth',
    'entity.skeleton.shoot': 'entity.egg.throw',
    'entity.egg.throw': 'entity.egg.throw',
    'block.unreviewed.break': 'new.break',
  });
  const original = structuredClone(upstream);
  const content = {
    sounds_java_to_bedrock: {
      'block.tuff.break': 'break.tuff',
      'block.wool.place': 'use.cloth',
      'entity.skeleton.shoot': 'random.bow',
      'block.unreviewed.break': 'old.break',
    },
    sounds_bedrock_to_java: { 'break.tuff': 'block.tuff.break' },
  };
  applySoundUpdate(content, upstream);
  expect(content.sounds_java_to_bedrock).toMatchObject({
    'block.tuff.break': 'break.tuff',
    'block.wool.place': 'use.cloth',
    'entity.skeleton.shoot': 'random.bow',
    'entity.egg.throw': 'entity.egg.throw',
    'block.unreviewed.break': 'new.break',
  });
  expect(content.sounds_bedrock_to_java).toMatchObject({
    'break.tuff': 'block.tuff.break',
    'block.tuff.break': 'block.tuff.break',
  });
  const other = { sounds_java_to_bedrock: { 'block.tuff.break': 'invalid' } };
  applySoundUpdate(other, upstream);
  expect(other.sounds_java_to_bedrock['block.tuff.break']).toBe('block.tuff.break');
  expect(upstream).toEqual(original);
});

it('uses the charged creeper texture from the Bedrock entity and keeps the previous export readable', async () => {
  const { options } = await fixture();
  await updateMappings(options);
  const bedrock = 'textures/entity/creeper/creeper_armor.png';
  for (const file of [options.baseMappingPath, path.join(options.mappingsDir, '1.21.4_to_1.21.50.json')]) {
    const java = (file === options.baseMappingPath ? 'assets/' : 'assets/minecraft/') + bedrock;
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    expect(data.java_to_bedrock[java]).toBe(bedrock);
    expect(data.bedrock_to_java[bedrock]).toBe(java);
    expect(data.bedrock_to_java['textures/entity/creeper/creeper_charged.png']).toBe(java);
  }
});

it('distinguishes stair and snow translations without inventing the pre-1.14 stone stairs key', () => {
  for (const [java, bedrock] of [['1.13.2', '1.13.0'], ['1.14.4', '1.14.0'], ['26.3.0', '1.26.60']]) {
    const { java_to_bedrock: forward, bedrock_to_java: reverse } = getPrismarineLanguageMappings(java, bedrock);
    expect(forward['block.minecraft.snow']).toBe('tile.snow_layer.name');
    expect(reverse['tile.snow.name']).toBe('block.minecraft.snow_block');
    expect(reverse['tile.stone_stairs.name']).toBe('block.minecraft.cobblestone_stairs');
    expect(forward['block.minecraft.stone_stairs']).toBe(java === '1.13.2' ? undefined : 'tile.normal_stone_stairs.name');
  }
});
