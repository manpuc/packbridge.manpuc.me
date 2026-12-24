import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { buildSoundMappings, updateMappings } from './generate_mappings.ts';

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
