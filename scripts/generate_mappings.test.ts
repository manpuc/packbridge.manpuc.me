import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GEYSER_SOUNDS_COMMIT,
  GEYSER_SOUNDS_URL,
  buildSoundMappings,
  fetchGeyserSounds,
  getPrismarineLanguageMappings,
  parseGeyserSounds,
  updateMappings,
  validateLanguageMappings,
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
  it('pins GEYSER_SOUNDS_URL to a specific upstream commit SHA instead of master', () => {
    expect(GEYSER_SOUNDS_COMMIT).toMatch(/^[0-9a-f]{40}$/);
    expect(GEYSER_SOUNDS_URL).toBe(
      `https://raw.githubusercontent.com/GeyserMC/mappings/${GEYSER_SOUNDS_COMMIT}/sounds.json`
    );
    expect(GEYSER_SOUNDS_URL).not.toContain('/master/');
  });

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

  it('allows identical duplicates after normalization and rejects conflicting duplicates', () => {
    const identical = parseGeyserSounds({
      'minecraft:block.grass.break': 'dig.grass',
      ' block.grass.break ': { play_sound: 'dig.grass', pitch: 1.0 },
    });
    expect(identical).toEqual({ 'block.grass.break': 'dig.grass' });

    expect(() =>
      parseGeyserSounds({
        'minecraft:block.grass.break': 'dig.grass',
        'block.grass.break': 'dig.stone',
      })
    ).toThrow(/Conflicting duplicate Geyser sound mapping.*block\.grass\.break/);

    expect(() =>
      parseGeyserSounds({
        'minecraft:entity.camel.saddle': 'mob.horse.leather',
        'entity.camel.saddle': { play_sound: 'random.pop', pitch: 0.8 },
      })
    ).toThrow(/Conflicting duplicate Geyser sound mapping.*entity\.camel\.saddle/);
  });

  it('rejects on any single invalid sound entry (no skipping) including unsafe prototype keys', () => {
    expect(() => parseGeyserSounds(null)).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds([])).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds('invalid')).toThrow(/expected a JSON object/);
    expect(() => parseGeyserSounds({})).toThrow(/object is empty/);
    expect(() =>
      parseGeyserSounds({
        'minecraft:block.grass.break': { playsound_mapping: 'dig.grass' },
      })
    ).toThrow(/Invalid Geyser sound mapping value/);

    // Single invalid entry mixed with valid entries must throw
    expect(() =>
      parseGeyserSounds({
        ...makeFakeSounds(20),
        'minecraft:bad.entry': 123,
      })
    ).toThrow(/Invalid Geyser sound mapping value.*bad\.entry/);

    expect(() =>
      parseGeyserSounds({
        ...makeFakeSounds(20),
        'minecraft:empty.value': '   ',
      })
    ).toThrow(/Invalid Geyser sound mapping value.*empty\.value/);

    expect(() =>
      parseGeyserSounds({
        ...makeFakeSounds(20),
        'minecraft:': 'dig.stone',
      })
    ).toThrow(/Invalid Geyser sound entry key/);

    for (const unsafeKey of ['__proto__', 'constructor', 'prototype']) {
      const raw = JSON.parse(
        `{"minecraft:ambient.cave":"ambient.cave","${unsafeKey}":"bad.target"}`
      );
      expect(() => parseGeyserSounds(raw)).toThrow(/Invalid Geyser sound entry key/);
    }
  });

  it('validates counts against abnormal drops in both directions for sounds and languages', () => {
    const existing = {
      java_to_bedrock: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`j.${i}`, `b.${i}`])),
      bedrock_to_java: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`b.${i}`, `j.${i}`])),
    };

    const collapsedJ2b = buildSoundMappings({});
    expect(() => validateSoundMappings(collapsedJ2b, existing, 'test.json')).toThrow(
      /sound java_to_bedrock.*dropped abnormally/
    );

    const collapsedB2j = {
      java_to_bedrock: existing.java_to_bedrock,
      bedrock_to_java: { 'dig.grass': 'block.grass.break' },
    };
    expect(() => validateSoundMappings(collapsedB2j, existing, 'test.json')).toThrow(
      /sound bedrock_to_java.*dropped abnormally/
    );

    expect(() =>
      validateLanguageMappings(
        { java_to_bedrock: {}, bedrock_to_java: {} },
        existing,
        'test.json'
      )
    ).toThrow(/java_to_bedrock language.*empty/);

    expect(() =>
      validateLanguageMappings(
        {
          java_to_bedrock: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`j.${i}`, `b.${i}`])),
          bedrock_to_java: existing.bedrock_to_java,
        },
        existing,
        'test.json'
      )
    ).toThrow(/language java_to_bedrock.*dropped abnormally/);

    // 80% retention threshold passes
    const healthy = {
      java_to_bedrock: Object.fromEntries(Array.from({ length: 85 }, (_, i) => [`j.${i}`, `b.${i}`])),
      bedrock_to_java: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`b.${i}`, `j.${i}`])),
    };
    expect(() => validateSoundMappings(healthy, existing, 'test.json')).not.toThrow();
    expect(() => validateLanguageMappings(healthy, existing, 'test.json')).not.toThrow();

    // Reject legacy float 0.8 (must NOT be silently treated as 0.8/5 = 16%) and invalid fractions
    expect(() => validateSoundMappings(healthy, existing, 'test.json', 0.8)).toThrow(
      /Invalid retention fraction \(0\.8\/5\)/
    );
    expect(() => validateLanguageMappings(healthy, existing, 'test.json', 0.8)).toThrow(
      /Invalid retention fraction \(0\.8\/5\)/
    );
    expect(() => validateSoundMappings(healthy, existing, 'test.json', -1, 5)).toThrow(
      /Invalid retention fraction/
    );
    expect(() => validateSoundMappings(healthy, existing, 'test.json', 4, 0)).toThrow(
      /Invalid retention fraction/
    );
    expect(() => validateSoundMappings(healthy, existing, 'test.json', 6, 5)).toThrow(
      /Invalid retention fraction/
    );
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

  it('leaves every mapping file byte-for-byte unchanged on fetch failure, single invalid entry, conflict, or abnormal drop', async () => {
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

    // 2. Single invalid sound entry mixed with valid entries
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse({
          ...makeFakeSounds(20),
          'minecraft:invalid.one': { wrong: true },
        }),
      })
    ).rejects.toThrow(/Invalid Geyser sound mapping value.*invalid\.one/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 3. Normalized key conflict (minecraft: prefix vs unprefixed, string vs play_sound)
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse({
          ...makeFakeSounds(20),
          'minecraft:block.test_0.break': 'dig.test_0',
          'block.test_0.break': { play_sound: 'dig.conflict' },
        }),
      })
    ).rejects.toThrow(/Conflicting duplicate Geyser sound mapping.*block\.test_0\.break/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 4. Partial/shrunk payload (passes first file of size 2, fails second file of size 20)
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse(makeFakeSounds(5)),
      })
    ).rejects.toThrow(/26\.3\.0_to_1\.26\.60\.json.*dropped abnormally/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // 5. soundsOnly abnormal B2J collapse leaves all files untouched
    const inflatedRevPath = path.join(path.dirname(baseMappingPath), 'mappings-sounds-only.json');
    const bloatedB2j = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`rev.${i}`, `j.${i}`]));
    await fs.writeFile(
      inflatedRevPath,
      JSON.stringify({
        sounds_java_to_bedrock: baselineJ2b,
        sounds_bedrock_to_java: bloatedB2j,
      }),
      'utf8'
    );
    const beforeSoundsOnly = await snapshotFiles([...allPaths, inflatedRevPath]);
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath: inflatedRevPath,
        soundsOnly: true,
      })
    ).rejects.toThrow(/mappings-sounds-only\.json.*sound bedrock_to_java.*dropped abnormally/);
    expect(await snapshotFiles([...allPaths, inflatedRevPath])).toEqual(beforeSoundsOnly);
  });

  it('fails closed in --sounds-only mode when existing sound tables are missing or empty', async () => {
    const valid = {
      sounds_java_to_bedrock: { 'block.grass.break': 'dig.grass' },
      sounds_bedrock_to_java: { 'dig.grass': 'block.grass.break' },
    };

    const cases: Array<{ name: string; base: Record<string, unknown>; expected: RegExp }> = [
      { name: 'missing j2b', base: { sounds_bedrock_to_java: valid.sounds_bedrock_to_java }, expected: /sounds_java_to_bedrock/ },
      { name: 'empty j2b', base: { sounds_java_to_bedrock: {}, sounds_bedrock_to_java: valid.sounds_bedrock_to_java }, expected: /sounds_java_to_bedrock/ },
      { name: 'missing b2j', base: { sounds_java_to_bedrock: valid.sounds_java_to_bedrock }, expected: /sounds_bedrock_to_java/ },
      { name: 'empty b2j', base: { sounds_java_to_bedrock: valid.sounds_java_to_bedrock, sounds_bedrock_to_java: {} }, expected: /sounds_bedrock_to_java/ },
    ];

    for (const testCase of cases) {
      const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
        { '1.21.4_to_1.21.50.json': valid },
        testCase.base
      );
      const before = await snapshotFiles(allPaths);
      await expect(
        updateMappings({ mappingsDir, baseMappingPath, soundsOnly: true })
      ).rejects.toThrow(testCase.expected);
      expect(await snapshotFiles(allPaths)).toEqual(before);
    }
  });

  it('fails closed when language mapping generation fails, returns empty, or drops abnormally', async () => {
    const baselineJ2b = { 'block.test_0.break': 'dig.test_0' };
    const baselineB2j = { 'dig.test_0': 'block.test_0.break' };
    const baselineLang = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`block.minecraft.test_${i}`, `tile.test_${i}.name`])
    );
    const baselineLangRev = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`tile.test_${i}.name`, `block.minecraft.test_${i}`])
    );

    const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
      {
        '1.21.4_to_1.21.50.json': {
          java_to_bedrock: {},
          bedrock_to_java: {},
          sounds_java_to_bedrock: baselineJ2b,
          sounds_bedrock_to_java: baselineB2j,
          lang_java_to_bedrock: baselineLang,
          lang_bedrock_to_java: baselineLangRev,
        },
      },
      {
        java_to_bedrock: {},
        bedrock_to_java: {},
        sounds_java_to_bedrock: baselineJ2b,
        sounds_bedrock_to_java: baselineB2j,
        lang_java_to_bedrock: baselineLang,
        lang_bedrock_to_java: baselineLangRev,
      }
    );

    const before = await snapshotFiles(allPaths);
    const validSoundsFetch = mockJsonResponse({ 'minecraft:block.test_0.break': 'dig.test_0' });

    // Language generator throws
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: validSoundsFetch,
        getLangMappingsFn: () => {
          throw new Error('minecraft-data missing language table');
        },
      })
    ).rejects.toThrow(/minecraft-data missing language table/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // Language generator returns empty
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: validSoundsFetch,
        getLangMappingsFn: () => ({ java_to_bedrock: {}, bedrock_to_java: {} }),
      })
    ).rejects.toThrow(/java_to_bedrock language.*empty/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // Language generator drops abnormally (<80%)
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: validSoundsFetch,
        getLangMappingsFn: () => ({
          java_to_bedrock: { 'block.minecraft.test_0': 'tile.test_0.name' },
          bedrock_to_java: { 'tile.test_0.name': 'block.minecraft.test_0' },
        }),
      })
    ).rejects.toThrow(/language java_to_bedrock.*dropped abnormally/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // --textures-only does NOT invoke language generator or fail when lang is missing
    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        texturesOnly: true,
        getLangMappingsFn: () => {
          throw new Error('should not be called in texturesOnly mode');
        },
      })
    ).resolves.toBeUndefined();
  });

  it('does not fall back to another version when target Java or Bedrock language data is null', async () => {
    const mockJavaNull = (version: string) => {
      if (version === '1.21.4' || version === 'bedrock_1.21.0' || version.startsWith('bedrock_')) {
        return { language: { 'block.minecraft.stone': 'Stone' } };
      }
      return null;
    };
    expect(() => getPrismarineLanguageMappings('1.18.2', '1.18.30', mockJavaNull)).toThrow(
      /Missing required PrismarineJS language data.*Java 1\.18\.2/
    );

    const mockBedrockNull = (version: string) => {
      if (version === '1.18.2' || version === 'bedrock_1.21.0') {
        return { language: { 'block.minecraft.stone': 'Stone' } };
      }
      return null;
    };
    expect(() => getPrismarineLanguageMappings('1.18.2', '1.18.30', mockBedrockNull)).toThrow(
      /Missing required PrismarineJS language data.*Bedrock 1\.18\.30/
    );

    const baseline = {
      java_to_bedrock: {},
      bedrock_to_java: {},
      sounds_java_to_bedrock: { 'block.test_0.break': 'dig.test_0' },
      sounds_bedrock_to_java: { 'dig.test_0': 'block.test_0.break' },
      lang_java_to_bedrock: { 'block.minecraft.stone': 'tile.stone.name' },
      lang_bedrock_to_java: { 'tile.stone.name': 'block.minecraft.stone' },
    };
    const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
      { '1.18.2_to_1.18.30.json': baseline },
      baseline
    );
    const before = await snapshotFiles(allPaths);

    await expect(
      updateMappings({
        mappingsDir,
        baseMappingPath,
        fetchFn: mockJsonResponse({ 'minecraft:block.test_0.break': 'dig.test_0' }),
        getLangMappingsFn: (j, b) => getPrismarineLanguageMappings(j, b, mockJavaNull),
      })
    ).rejects.toThrow(/Missing required PrismarineJS language data.*Java 1\.18\.2/);
    expect(await snapshotFiles(allPaths)).toEqual(before);

    // Invalid filename without _to_ version pair also fails before writing any file
    const badFileSetup = await makeTempMappingsDir({ 'invalid.json': baseline }, baseline);
    const beforeBadFile = await snapshotFiles(badFileSetup.allPaths);
    await expect(
      updateMappings({
        mappingsDir: badFileSetup.mappingsDir,
        baseMappingPath: badFileSetup.baseMappingPath,
        fetchFn: mockJsonResponse({ 'minecraft:block.test_0.break': 'dig.test_0' }),
      })
    ).rejects.toThrow(/Invalid mapping filename "invalid\.json"/);
    expect(await snapshotFiles(badFileSetup.allPaths)).toEqual(beforeBadFile);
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

  it('rejects legacy minRetentionRatio and invalid fractions at updateMappings entry before fetch or write', async () => {
    const baselineJ2b = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`block.test_${i}.break`, `dig.test_${i}`])
    );
    const baselineB2j = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`dig.test_${i}`, `block.test_${i}.break`])
    );
    const baseline = {
      java_to_bedrock: {},
      bedrock_to_java: {},
      sounds_java_to_bedrock: baselineJ2b,
      sounds_bedrock_to_java: baselineB2j,
      lang_java_to_bedrock: {},
      lang_bedrock_to_java: {},
    };
    const { mappingsDir, baseMappingPath, allPaths } = await makeTempMappingsDir(
      { '1.21.4_to_1.21.50.json': baseline },
      baseline
    );
    const before = await snapshotFiles(allPaths);

    const fetchSpy = vi.fn(mockJsonResponse(makeFakeSounds(8)));
    const writeSpy = vi.spyOn(fs, 'writeFile');

    const invalidCases: Array<{ options: Record<string, unknown>; expected: RegExp }> = [
      { options: { minRetentionRatio: 0.9 }, expected: /Legacy option "minRetentionRatio"/ },
      { options: { minRetentionRatio: undefined }, expected: /Legacy option "minRetentionRatio"/ },
      { options: { minRetentionNumerator: 0.8 }, expected: /Invalid retention fraction \(0\.8\/5\)/ },
      { options: { minRetentionNumerator: 4, minRetentionDenominator: 5.5 }, expected: /Invalid retention fraction \(4\/5\.5\)/ },
      { options: { minRetentionNumerator: 6, minRetentionDenominator: 5 }, expected: /Invalid retention fraction \(6\/5\)/ },
      { options: { minRetentionNumerator: 4, minRetentionDenominator: 0 }, expected: /Invalid retention fraction \(4\/0\)/ },
      { options: { minRetentionNumerator: 4, minRetentionDenominator: -1 }, expected: /Invalid retention fraction \(4\/-1\)/ },
      { options: { minRetentionNumerator: -1, minRetentionDenominator: 5 }, expected: /Invalid retention fraction \(-1\/5\)/ },
    ];

    try {
      for (const { options, expected } of invalidCases) {
        fetchSpy.mockClear();
        writeSpy.mockClear();
        await expect(
          updateMappings({
            mappingsDir,
            baseMappingPath,
            fetchFn: fetchSpy as unknown as typeof fetch,
            ...options,
          } as Parameters<typeof updateMappings>[0])
        ).rejects.toThrow(expected);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(writeSpy).not.toHaveBeenCalled();
      }
      expect(await snapshotFiles(allPaths)).toEqual(before);
    } finally {
      writeSpy.mockRestore();
    }
  });
});
