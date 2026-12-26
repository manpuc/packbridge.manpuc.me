import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { applySoundUpdate, buildSoundMappings, getPrismarineLanguageMappings, updateMappings } from './generate_mappings.ts';
import { FALLBACK_PAIR, LANGUAGE_SOURCES } from './mapping-sources.ts';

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

it('rebuilds reverse sounds from standalone events, including on the second full run', async () => {
  const { options, snapshot } = await fixture();
  const event = 'block.note_block.imitate.creeper';
  const noHit = 'entity.player.attack.nodamage';
  const source = {
    java_to_bedrock: {}, bedrock_to_java: {},
    sounds_java_to_bedrock: { [event]: 'note.creeper', [noHit]: 'game.player.attack.nodamage' },
    sounds_bedrock_to_java: { 'note.creeper': event, 'game.player.attack.nodamage': noHit },
    lang_java_to_bedrock: {}, lang_bedrock_to_java: {},
  };
  for (const file of [path.join(options.mappingsDir, '1.21.4_to_1.21.50.json'), options.baseMappingPath]) {
    await fs.writeFile(file, JSON.stringify(source));
  }
  const run = () => updateMappings({
    ...options, texturesOnly: false,
    fetchFn: async () => Response.json({
      ['minecraft:' + event]: { play_sound: 'random.fuse' },
      [noHit]: 'game.player.attack.nodamage',
      'entity.player.attack.weak': 'game.player.attack.nodamage',
      'entity.painting.place': 'block.painting.place',
      'probe.new': 'probe.mapped',
    }),
    getLangMappingsFn: () => ({ java_to_bedrock: { a: 'b' }, bedrock_to_java: { b: 'a' } }),
  });
  await run();
  const first = await snapshot();
  for (const file of first.slice(0, 2)) {
    const result = JSON.parse(String(file));
    expect(result.sounds_java_to_bedrock).toMatchObject({ ...source.sounds_java_to_bedrock, 'probe.new': 'probe.mapped' });
    expect(result.sounds_bedrock_to_java).toMatchObject({ ...source.sounds_bedrock_to_java, 'probe.mapped': 'probe.new' });
    expect(result.sounds_java_to_bedrock['entity.painting.place']).toBeUndefined();
    expect(result.sounds_bedrock_to_java['block.painting.place']).toBeUndefined();
  }
  await run();
  expect(await snapshot()).toEqual(first);
});

it('keeps every shipped table byte-stable on offline refreshes with the registered sources', async () => {
  const dir = path.resolve(import.meta.dirname, '../src/lib/pack/mappings');
  const files = (await fs.readdir(dir)).filter(f => f.endsWith('.json')).sort();
  expect(files).toEqual(Object.keys(LANGUAGE_SOURCES).map(pair => pair + '.json').sort());
  const { options } = await fixture();
  for (const name of [...files, '../mappings.json']) {
    await fs.copyFile(path.join(dir, name), path.join(options.mappingsDir, name));
  }
  await updateMappings(options);
  await updateMappings({ ...options, texturesOnly: false, soundsOnly: true });
  await updateMappings({ ...options, texturesOnly: false, langOnly: true });
  for (const name of [...files, '../mappings.json']) {
    const before = await fs.readFile(path.join(dir, name), 'utf8');
    const after = await fs.readFile(path.join(options.mappingsDir, name), 'utf8');
    expect(after === before, name).toBe(true);
  }
});

it('does not mix custom output paths and real mapping files or fetch with an incomplete registry', async () => {
  const { options } = await fixture();
  const fetchFn = vi.fn();
  const directory: { readdir(path: string): Promise<string[]> } = fs;
  const readdir = vi.spyOn(directory, 'readdir').mockResolvedValue([FALLBACK_PAIR + '.json']);
  await expect(updateMappings({ mappingsDir: options.mappingsDir, fetchFn })).rejects.toThrow(/supply both/i);
  await expect(updateMappings({ baseMappingPath: options.baseMappingPath, fetchFn })).rejects.toThrow(/supply both/i);
  expect(readdir).not.toHaveBeenCalled();
  await expect(updateMappings({ fetchFn })).rejects.toThrow(/Missing mapping table/i);
  expect(fetchFn).not.toHaveBeenCalled();
});

it.each(['sounds_java_to_bedrock', 'sounds_bedrock_to_java', 'lang_java_to_bedrock', 'lang_bedrock_to_java'])(
  'stops a full refresh before an unrelated addition can mask a missing %s key', async field => {
    const source = {
      java_to_bedrock: {}, bedrock_to_java: {},
      sounds_java_to_bedrock: { 'probe.event': 'probe.target' },
      sounds_bedrock_to_java: { 'probe.target': 'probe.event' },
      lang_java_to_bedrock: { foo: 'bar' }, lang_bedrock_to_java: { bar: 'foo' },
    };
    const { options, snapshot } = await fixture({ ...source, [field]: { 'manual.key': 'keep' } });
    await fs.writeFile(path.join(options.mappingsDir, '1.21.4_to_1.21.50.json'), JSON.stringify(source));
    const before = await snapshot();
    await expect(updateMappings({
      ...options, texturesOnly: false, fetchFn: async () => Response.json(source.sounds_java_to_bedrock),
      getLangMappingsFn: () => ({ java_to_bedrock: source.lang_java_to_bedrock, bedrock_to_java: source.lang_bedrock_to_java }),
    })).rejects.toThrow(/manual.key.*mappings.json/);
    expect(await snapshot()).toEqual(before);
  }
);

it('rejects unknown versions and malformed language data instead of guessing by distance or key count', () => {
  const loader = vi.fn(() => ({ language: { a: 'ok', b: null } }));
  expect(() => getPrismarineLanguageMappings('99.1.0', '1.26.60', loader)).toThrow(/unregistered/i);
  expect(loader).not.toHaveBeenCalled();
  expect(() => getPrismarineLanguageMappings('1.21.4', '1.21.50', loader)).toThrow(/language data/i);
});

it.each(['1.21.4_to_1.21.50_to_1.26.60.json', '99.1.0_to_1.26.60.json'])(
  'does not silently include an unregistered output even on a partial run (%s)', async name => {
    const { options, snapshot } = await fixture();
    const file = path.join(options.mappingsDir, name);
    const before = await snapshot();
    await fs.writeFile(file, String(before[0]));
    await expect(updateMappings(options)).rejects.toThrow(/filename|unregistered/i);
    expect(await fs.readFile(file, 'utf8')).toBe(before[0]);
    expect((await snapshot()).slice(0, 2)).toEqual(before.slice(0, 2));
  }
);

it('rejects conflicting partial modes and malformed existing sound entries without changing any table', async () => {
  const fields = {
    sounds_java_to_bedrock: { 'block.grass.break': 'dig.grass' },
    sounds_bedrock_to_java: { 'dig.grass': 'block.grass.break', 'invalid.key': null },
  };
  const { options, snapshot } = await fixture(fields);
  await fs.writeFile(path.join(options.mappingsDir, '1.21.4_to_1.21.50.json'), JSON.stringify(fields));
  const before = await snapshot();
  await expect(updateMappings({ ...options, langOnly: true })).rejects.toThrow(/only one/i);
  await expect(updateMappings({ ...options, texturesOnly: false, soundsOnly: true })).rejects.toThrow(/invalid.key/);
  expect(await snapshot()).toEqual(before);
});

it('rolls back an earlier replacement without overwriting a manual edit made during staging', async () => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  const edit = JSON.stringify({ java_to_bedrock: { manual: 'target' }, bedrock_to_java: { target: 'manual' } });
  const rename = fs.rename.bind(fs);
  vi.spyOn(fs, 'rename').mockImplementation(async (src, dst) => {
    await rename(src, dst);
    if (String(dst).endsWith('1.21.4_to_1.21.50.json')) await fs.writeFile(options.baseMappingPath, edit);
  });
  await expect(updateMappings(options)).rejects.toThrow(/changed.*mappings.json/i);
  expect(await snapshot()).toEqual([before[0], edit, ...before.slice(2)]);
});

it('protects a manual reverse-only choice when another forward key points to the same destination', async () => {
  const bedrock = 'textures/blocks/shared.png';
  const { options, snapshot } = await fixture({
    java_to_bedrock: { 'assets/textures/block/alias.png': bedrock },
    bedrock_to_java: { [bedrock]: 'assets/textures/block/custom.png' },
  });
  const before = await snapshot();
  await expect(updateMappings(options)).rejects.toThrow(/shared.png.*B2J_ONLY_OVERRIDES/);
  expect(await snapshot()).toEqual(before);
});

it('preserves existing key order while adding explicit texture overrides', async () => {
  const reverse = {
    'textures/blocks/water_still_grey.png': 'assets/textures/block/water_still.png',
    'textures/blocks/tallgrass.png': 'assets/textures/block/grass.png',
  };
  const { options } = await fixture({ bedrock_to_java: reverse });
  await updateMappings(options);
  const data = JSON.parse(await fs.readFile(options.baseMappingPath, 'utf8'));
  expect(Object.keys(data.bedrock_to_java).slice(0, 2)).toEqual(Object.keys(reverse));
  expect(data.bedrock_to_java).toMatchObject(reverse);
  expect(data.java_to_bedrock['assets/textures/entity/conduit/base.png']).toBe('textures/blocks/conduit_base.png');
  expect(data.java_to_bedrock['assets/textures/block/conduit.png']).toBeUndefined();
});

it('rejects different bytes at the pinned URL even when the response contains valid events', async () => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ 'block.test': 'dig.test' }));
  await expect(updateMappings({ ...options, texturesOnly: false })).rejects.toThrow(/Unexpected Geyser/);
  expect(await snapshot()).toEqual(before);
});

it('leaves the original for manual recovery if the installed file was edited during rollback', async () => {
  const { options, snapshot } = await fixture();
  const before = await snapshot();
  const first = path.join(options.mappingsDir, '1.21.4_to_1.21.50.json');
  const rename = fs.rename.bind(fs);
  vi.spyOn(fs, 'rename').mockImplementation(async (src, dst) => {
    if (dst === options.baseMappingPath) {
      await fs.writeFile(first, 'manual draft');
      throw new Error('synthetic install failure');
    }
    await rename(src, dst);
  });
  await expect(updateMappings(options)).rejects.toThrow(/rollback was incomplete/);
  expect(await fs.readFile(first, 'utf8')).toBe('manual draft');
  const [backup] = (await fs.readdir(options.mappingsDir)).filter(file => file.startsWith('.packbridge-'));
  expect(await fs.readFile(path.join(options.mappingsDir, backup, 'original'), 'utf8')).toBe(before[0]);
  expect(await fs.readFile(options.baseMappingPath, 'utf8')).toBe(before[1]);
});
