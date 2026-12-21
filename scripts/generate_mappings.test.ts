import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildSoundMappings,
  fetchGeyserSounds,
  parseGeyserSounds,
  updateMappings,
  validateSoundMappings,
} from './generate_mappings.ts';

const tempDirs: string[] = [];

async function makeTempMappingsDir(
  versionedFiles: Record<string, unknown>,
  baseContent: unknown
): Promise<{ mappingsDir: string; baseMappingPath: string; allPaths: string[] }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'packbridge-sounds-test-'));
  tempDirs.push(root);
  const mappingsDir = path.join(root, 'mappings');
  await fs.mkdir(mappingsDir, { recursive: true });

  const allPaths: string[] = [];
  for (const [name, content] of Object.entries(versionedFiles)) {
    const filePath = path.join(mappingsDir, name);
    await fs.writeFile(filePath, JSON.stringify(content, null, 2), 'utf8');
    allPaths.push(filePath);
  }

  const baseMappingPath = path.join(root, 'mappings.json');
  await fs.writeFile(baseMappingPath, JSON.stringify(baseContent, null, 2), 'utf8');
  allPaths.push(baseMappingPath);

  return { mappingsDir, baseMappingPath, allPaths };
}

async function snapshotFiles(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of paths) {
    out[p] = await fs.readFile(p, 'utf8');
  }
  return out;
}

function makeFakeSounds(count: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    out[`minecraft:block.test_${i}.break`] = `dig.test_${i}`;
  }
  return out;
}

function mockJsonResponse(body: unknown, ok = true, status = 200, statusText = 'OK'): typeof fetch {
  return (async () =>
    ({
      ok,
      status,
      statusText,
      json: async () => body,
    }) as Response) as typeof fetch;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('generate_mappings sound support', () => {
  it('parses both string and play_sound object entries and strips minecraft: prefix', () => {
    const raw = {
      'minecraft:ambient.cave': 'ambient.cave',
      'minecraft:block.grass.break': 'dig.grass',
      'minecraft:ui.button.click': 'random.click',
      'minecraft:block.amethyst_block.break': 'break.amethyst_block',
      'minecraft:entity.camel.saddle': {
        pitch: 0.8,
        play_sound: 'mob.horse.leather',
        volume: 0.5,
      },
      'minecraft:entity.parrot.imitate.creeper': {
        pitch: 1.8,
        play_sound: 'random.fuse',
        volume: 0.6,
      },
      'minecraft:block.note_block.imitate.creeper': {
        pitch: 0.5,
        play_sound: 'random.fuse',
      },
    };

    const parsed = parseGeyserSounds(raw);
    expect(Object.keys(parsed)).toHaveLength(7);
    expect(Object.keys(parsed).filter((k) => k.startsWith('minecraft:'))).toHaveLength(0);
    expect(parsed['ambient.cave']).toBe('ambient.cave');
    expect(parsed['block.grass.break']).toBe('dig.grass');
    expect(parsed['entity.camel.saddle']).toBe('mob.horse.leather');
    expect(parsed['entity.parrot.imitate.creeper']).toBe('random.fuse');
    expect(parsed['block.note_block.imitate.creeper']).toBe('random.fuse');

    const built = buildSoundMappings(parsed);
    expect(Object.keys(built.java_to_bedrock)).toHaveLength(7);
    expect(built.java_to_bedrock['block.grass.break']).toBe('dig.grass');
    expect(built.java_to_bedrock['entity.camel.saddle']).toBe('mob.horse.leather');
    expect(built.java_to_bedrock['entity.parrot.imitate.creeper']).toBe('random.fuse');

    // Authoritative B2J overrides + canonical reverse mappings
    expect(built.bedrock_to_java['dig.grass']).toBe('block.grass.break');
    expect(built.bedrock_to_java['random.click']).toBe('ui.button.click');
    expect(built.bedrock_to_java['random.fuse']).toBe('entity.tnt.primed');
    expect(built.bedrock_to_java['break.amethyst_block']).toBe('block.amethyst_block.break');
    expect(built.bedrock_to_java['ambient.cave']).toBe('ambient.cave');
    expect(built.bedrock_to_java['mob.horse.leather']).toBe('entity.camel.saddle');
    expect(Object.keys(built.bedrock_to_java).some((k) => k.startsWith('minecraft:'))).toBe(false);
    expect(Object.values(built.bedrock_to_java).some((v) => v.startsWith('minecraft:'))).toBe(false);
  });

  it('rejects invalid, empty, legacy playsound_mapping-only, and mostly-malformed payloads', () => {
    expect(() => parseGeyserSounds(null)).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds([])).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds('invalid')).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds({})).toThrow(/object is empty/);
    expect(() =>
      parseGeyserSounds({
        'minecraft:block.grass.break': { playsound_mapping: 'dig.grass' },
      })
    ).toThrow(/no valid sound mappings/);
    expect(() =>
      parseGeyserSounds({
        'minecraft:a': 'ok.a',
        'minecraft:b': 123,
        'minecraft:c': { wrong: true },
        'minecraft:d': '',
      })
    ).toThrow(/too many invalid entries/);
  });

  it('ignores unsafe prototype keys during parsing', () => {
    const raw = JSON.parse(
      '{"__proto__":"bad.proto","constructor":"bad.ctor","prototype":"bad.pt","minecraft:ambient.cave":"ambient.cave","minecraft:block.stone.break":"dig.stone","minecraft:block.grass.break":"dig.grass","minecraft:ui.button.click":"random.click"}'
    );
    const parsed = parseGeyserSounds(raw);
    expect(Object.hasOwn(parsed, 'constructor')).toBe(false);
    expect(Object.hasOwn(parsed, 'prototype')).toBe(false);
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.keys(parsed)).toEqual([
      'ambient.cave',
      'block.stone.break',
      'block.grass.break',
      'ui.button.click',
    ]);
  });

  it('validates counts against abnormal drops in both directions', () => {
    const existing = {
      java_to_bedrock: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`j.${i}`, `b.${i}`])),
      bedrock_to_java: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`b.${i}`, `j.${i}`])),
    };

    const collapsedJ2b = buildSoundMappings({});
    expect(() => validateSoundMappings(collapsedJ2b, existing, 'test.json')).toThrow(
      /java_to_bedrock.*dropped abnormally/
    );

    const collapsedB2j = {
      java_to_bedrock: existing.java_to_bedrock,
      bedrock_to_java: { 'dig.grass': 'block.grass.break' },
    };
    expect(() => validateSoundMappings(collapsedB2j, existing, 'test.json')).toThrow(
      /bedrock_to_java.*dropped abnormally/
    );

    // 80% retention threshold passes
    const healthy = {
      java_to_bedrock: Object.fromEntries(Array.from({ length: 85 }, (_, i) => [`j.${i}`, `b.${i}`])),
      bedrock_to_java: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`b.${i}`, `j.${i}`])),
    };
    expect(() => validateSoundMappings(healthy, existing, 'test.json')).not.toThrow();
  });

  it('fetchGeyserSounds fails closed on HTTP error and network rejection', async () => {
    await expect(
      fetchGeyserSounds('https://example.test/sounds.json', mockJsonResponse({}, false, 503, 'Service Unavailable'))
    ).rejects.toThrow(/503 Service Unavailable/);

    const rejectingFetch = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    await expect(fetchGeyserSounds('https://example.test/sounds.json', rejectingFetch)).rejects.toThrow(
      /network down/
    );
  });

  it('leaves every mapping file byte-for-byte unchanged on fetch failure, invalid data, or abnormal drop', async () => {
    const baselineJ2b = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`block.test_${i}.break`, `dig.test_${i}`])
    );
    const baselineB2j = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`dig.test_${i}`, `block.test_${i}.break`])
    );
    const smallJ2b = { 'block.test_0.break': 'dig.test_0', 'block.test_1.break': 'dig.test_1' };
    const smallB2j = { 'dig.test_0': 'block.test_0.break', 'dig.test_1': 'block.test_1.break' };

    const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
      {
        // Would pass on its own with 5 entries, but 26.3.0 file below fails!
        '1.21.4_to_1.21.50.json': {
          java_to_bedrock: {},
          bedrock_to_java: {},
          sounds_java_to_bedrock: smallJ2b,
          sounds_bedrock_to_java: smallB2j,
          lang_java_to_bedrock: {},
          lang_bedrock_to_java: {},
        },
        '26.3.0_to_1.26.60.json': {
          java_to_bedrock: {},
          bedrock_to_java: {},
          sounds_java_to_bedrock: baselineJ2b,
          sounds_bedrock_to_java: baselineB2j,
          lang_java_to_bedrock: {},
          lang_bedrock_to_java: {},
        },
      },
      {
        java_to_bedrock: {},
        bedrock_to_java: {},
        sounds_java_to_bedrock: baselineJ2b,
        sounds_bedrock_to_java: baselineB2j,
        lang_java_to_bedrock: {},
        lang_bedrock_to_java: {},
      }
    );

    const before = await snapshotFiles(allPaths);

    // 1. Fetch HTTP error
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse({}, false, 500, 'Internal Server Error'),
      })
    ).rejects.toThrow(/500 Internal Server Error/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 2. Invalid legacy format payload (would have collapsed to 1 J2B / 17 B2J before fix)
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse({ 'minecraft:block.grass.break': { playsound_mapping: 'dig.grass' } }),
      })
    ).rejects.toThrow(/no valid sound mappings/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 3. Partial/shrunk payload (passes first file of size 2, fails second file of size 20)
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse(makeFakeSounds(5)),
      })
    ).rejects.toThrow(/26\.3\.0_to_1\.26\.60\.json.*dropped abnormally/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 4. soundsOnly abnormal B2J collapse leaves all files untouched
    const inflatedRevBase = {
      mappingsDir,
      baseMappingPath: path.join(path.dirname(baseMappingPath), 'mappings-sounds-only.json'),
    };
    const bloatedB2j = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`rev.${i}`, `j.${i}`]));
    await fs.writeFile(
      inflatedRevBase.baseMappingPath,
      JSON.stringify({
        sounds_java_to_bedrock: baselineJ2b,
        sounds_bedrock_to_java: bloatedB2j,
      }),
      'utf8'
    );
    const beforeSoundsOnly = await snapshotFiles([...allPaths, inflatedRevBase.baseMappingPath]);
    await expect(
      updateMappings({
        mappingsDir: inflatedRevBase.mappingsDir,
        baseMappingPath: inflatedRevBase.baseMappingPath,
        soundsOnly: true,
      })
    ).rejects.toThrow(/mappings-sounds-only\.json.*bedrock_to_java.*dropped abnormally/);
    expect(await snapshotFiles([...allPaths, inflatedRevBase.baseMappingPath])).toEqual(beforeSoundsOnly);
  });

  it('updates all files cleanly when upstream provides valid string and play_sound entries', async () => {
    const existingSmall = {
      'block.test_0.break': 'dig.test_0',
      'block.test_1.break': 'dig.test_1',
    };
    const existingSmallRev = {
      'dig.test_0': 'block.test_0.break',
      'dig.test_1': 'block.test_1.break',
    };

    const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
      {
        '1.21.4_to_1.21.50.json': {
          java_to_bedrock: {},
          bedrock_to_java: {},
          sounds_java_to_bedrock: existingSmall,
          sounds_bedrock_to_java: existingSmallRev,
          lang_java_to_bedrock: {},
          lang_bedrock_to_java: {},
        },
      },
      {
        java_to_bedrock: {},
        bedrock_to_java: {},
        sounds_java_to_bedrock: existingSmall,
        sounds_bedrock_to_java: existingSmallRev,
        lang_java_to_bedrock: {},
        lang_bedrock_to_java: {},
      }
    );

    const payload = {
      ...makeFakeSounds(10),
      'minecraft:block.grass.break': 'dig.grass',
      'minecraft:entity.camel.saddle': {
        pitch: 0.8,
        play_sound: 'mob.horse.leather',
        volume: 0.5,
      },
    };

    await updateMappings({
      mappingsDir,
      baseMappingPath,
      fetchFn: mockJsonResponse(payload),
    });

    for (const p of allPaths) {
      const updated = JSON.parse(await fs.readFile(p, 'utf8'));
      expect(Object.keys(updated.sounds_java_to_bedrock)).toHaveLength(12);
      expect(updated.sounds_java_to_bedrock['block.grass.break']).toBe('dig.grass');
      expect(updated.sounds_java_to_bedrock['entity.camel.saddle']).toBe('mob.horse.leather');
      expect(updated.sounds_bedrock_to_java['dig.grass']).toBe('block.grass.break');
      expect(updated.sounds_bedrock_to_java['mob.horse.leather']).toBe('entity.camel.saddle');
      expect(updated.sounds_bedrock_to_java['dig.test_0']).toBe('block.test_0.break');
      expect(Object.keys(updated.sounds_java_to_bedrock).some((k) => k.startsWith('minecraft:'))).toBe(false);
    }
  });
});
