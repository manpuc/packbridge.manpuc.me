// Read pinned Vanilla directories locally. Generated ZIPs contain synthetic pixels only.
// Usage: node scripts/audit-entity-textures.mjs JAVA_ASSETS_ROOT BEDROCK_RESOURCE_PACK_ROOT [WORKTREE] [1.26.60|1.26.70] [--faces]
import { readdir, readFile, open } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { createViteServer } from 'vitest/node';
import { auditFaces } from './audit-model-faces.mjs';
import { strToU8, unzipSync, zipSync } from 'fflate';

const args = process.argv.slice(2);
const [javaArg, bedrockArg, worktree = '.', engine = '1.26.70'] = args.filter(arg => arg !== '--faces');
if (!['1.26.60', '1.26.70'].includes(engine)) throw new Error('Use a pinned 1.26.60 or 1.26.70 resource pack');
if (!javaArg || !bedrockArg) throw new Error('Pass the Java assets root and the Bedrock resource_pack root');
const editions = ['java', 'bedrock'];
const roots = { java: resolve(javaArg), bedrock: resolve(bedrockArg) };
const folders = { java: 'assets/minecraft/textures', bedrock: 'textures' };
const prefixes = { java: folders.java + '/entity/', bedrock: folders.bedrock + '/entity/' };
const stem = (path) => path.replace(/\.(png|tga)$/i, '');

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

function dimensions(bytes, path) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (/\.tga$/i.test(path)) return bytes.length >= 18 ? [view.getUint16(12, true), view.getUint16(14, true)] : null;
  return bytes.length >= 24 && view.getUint32(0) === 0x89504e47 ? [view.getUint32(16), view.getUint32(20)] : null;
}

async function index(edition) {
  const textures = new Map();
  for await (const path of walk(resolve(roots[edition], folders[edition]))) {
    if (!/\.(png|tga)$/i.test(path)) continue;
    const file = await open(path);
    try {
      const b = Buffer.alloc(24);
      const { bytesRead } = await file.read(b, 0, b.length, 0);
      const id = relative(roots[edition], path).replaceAll('\\', '/');
      const size = dimensions(b.subarray(0, bytesRead), id);
      if (size?.every(n => n > 0)) textures.set(id, size);
    } finally {
      await file.close();
    }
  }
  return textures;
}

// Independent renderer targets. A stale generated mapping cannot be its own oracle.
const sheets = [
  ['piglin/zombified_piglin', 'piglin/zombie_piglin', 'piglin'],
  ['piglin/piglin', 'piglin/piglin', 'piglin'],
  ['piglin/piglin_baby', 'piglin/piglin_baby', 'piglin.baby'],
  ['piglin/piglin_brute', 'piglin/piglin_brute', 'piglin'],
  ['piglin/zombified_piglin_baby', 'piglin/zombie_piglin_baby', 'piglin.baby'],
  ['cow/mooshroom_red', 'cow/mooshroom_v2', 'mooshroom.v2'],
  ['cow/mooshroom_brown', 'cow/brown_mooshroom_v2', 'mooshroom.v2'],
  ['bat/bat', 'bat_v2', 'bat_v2'],
  ['blaze/blaze', 'blaze', 'blaze'],
];

function expectedTargets(source, from, mapped) {
  const path = stem(source).slice(prefixes[from].length);
  for (const [java, bedrock] of sheets) {
    if (from === 'java' && path === java) return [prefixes.bedrock + bedrock + (bedrock === 'blaze' ? '.tga' : '.png')];
    if (from === 'bedrock' && path === bedrock) return [prefixes.java + java + '.png'];
  }
  if (/^sheep\/sheep(?:_wool(?:_undercoat)?)?$/.test(path)) {
    return from === 'java' ? [prefixes.bedrock + 'sheep/sheep.tga'] :
      ['', '_wool', '_wool_undercoat'].map(s => prefixes.java + 'sheep/sheep' + s + '.png');
  }
  if (from === 'java' && source === prefixes.java + 'equipment/donkey_saddle/saddle.png') {
    return [prefixes.bedrock + 'horse2/donkey.png'];
  }
  if (/^horse2?\/donkey(?:_baby)?$/.test(path)) {
    if (from === 'java') return [prefixes.bedrock + path.replace(/^horse\//, 'horse2/') + '.png'];
    return [prefixes.java + path.replace(/^horse2\//, 'horse/') + '.png',
      ...(path.endsWith('/donkey') ? [prefixes.java + 'equipment/donkey_saddle/saddle.png'] : [])];
  }
  return mapped ? [mapped] : [];
}

function peers(path) {
  if (/\/sheep\/sheep(?:_wool(?:_undercoat)?)?\.png$/.test(path)) {
    return ['', '_wool', '_wool_undercoat'].map(s => prefixes.java + 'sheep/sheep' + s + '.png');
  }
  if ([prefixes.java + 'horse/donkey.png', prefixes.java + 'equipment/donkey_saddle/saddle.png'].includes(path)) {
    return [prefixes.java + 'horse/donkey.png', prefixes.java + 'equipment/donkey_saddle/saddle.png'];
  }
  return [];
}

const { java: javaTextures, bedrock: bedrockTextures } =
  Object.fromEntries(await Promise.all(editions.map(async edition => [edition, await index(edition)])));
const catalogs = { java: javaTextures, bedrock: bedrockTextures };
const vite = await createViteServer({
  root: resolve(worktree), configFile: false, appType: 'custom', logLevel: 'silent',
  server: { middlewareMode: true, watch: null, ws: false },
});

try {
  const { convertBuffer } = await vite.ssrLoadModule('/src/lib/pack/convert-core.ts');
  const { loadMappings, getTargetContext, getActiveMappings, getFallbackMappings } = await vite.ssrLoadModule('/src/lib/pack/rules.ts');
  const { parseJsonc } = await vite.ssrLoadModule('/src/lib/pack/metadata.ts');
  const image = await vite.ssrLoadModule('/src/lib/pack/processors/image.ts');
  const { encodeRgbaToPngSync, encodeRgbaToTgaSync, decodePngToRgbaSync } = image;
  const refs = new Map();
  const geometry = new Map();
  const clientEntityBindings = [];
  const identities = new Set();
  for await (const file of walk(resolve(roots.bedrock, 'entity'))) {
    if (!file.endsWith('.json')) continue;
    try {
      const model = parseJsonc(await readFile(file, 'utf8'))?.['minecraft:client_entity']?.description;
      if (!model?.identifier) continue;
      identities.add(model.identifier);
      clientEntityBindings.push({
        identifier: model.identifier, file: relative(roots.bedrock, file),
        textures: model.textures ?? {}, geometries: model.geometry ?? {},
        minEngine: model.min_engine_version ?? '0.0.0', controllers: model.render_controllers ?? [],
        materials: model.materials ?? {},
      });
      for (const texture of Object.values(model.textures ?? {})) {
        if (typeof texture !== 'string') continue;
        const names = refs.get(stem(texture)) ?? new Set();
        names.add(model.identifier);
        refs.set(stem(texture), names);
      }
    } catch { /* Unreadable metadata cannot establish a reference. */ }
  }
  for await (const file of walk(resolve(roots.bedrock, 'models/entity'))) {
    if (!file.endsWith('.json')) continue;
    try {
      const model = parseJsonc(await readFile(file, 'utf8'));
      for (const geo of model?.['minecraft:geometry'] ?? []) {
        if (geo.description?.identifier) geometry.set(geo.description.identifier, geo);
      }
      for (const [name, geo] of Object.entries(model ?? {})) {
        if (name.startsWith('geometry.')) geometry.set(name.split(':')[0], geo);
      }
    } catch { /* Unreadable metadata cannot establish a UV layout. */ }
  }
  const summary = { engine, bedrockIdentifiers: identities.size, bedrockGeometries: geometry.size, bedrockDirectTextureRefs: refs.size, directions: {} };
  const rows = [];
  const imageCache = new Map();
  function synthetic([w, h], scale, path, tag = 120) {
    w *= scale;
    h *= scale;
    if (w > 2048 || h > 2048 || w * h > 1024 * 1024) return null;
    const tga = /\.tga$/i.test(path);
    const key = [w, h, tga, tag].join('/');
    if (!imageCache.has(key)) {
      const px = new Uint8Array(w * h * 4).fill(tag);
      for (let i = 3; i < px.length; i += 4) px[i] = 255;
      imageCache.set(key, (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(w, h, px));
    }
    return imageCache.get(key);
  }
  const json = value => strToU8(JSON.stringify(value));
  const metadata = {
    java: { 'pack.mcmeta': json({ pack: { pack_format: 104, description: 'Synthetic audit' } }) },
    bedrock: { 'manifest.json': json({ header: { name: 'Synthetic audit', min_engine_version: engine.split('.').map(Number) } }) },
  };
  async function convert(files, direction) {
    const zip = zipSync(files);
    return convertBuffer(zip.slice().buffer, 'entity-audit.zip', {
      direction, javaVersionId: '26.4.0', bedrockVersionId: engine,
      enableModelConversion: true, enableGuiConversion: false, enableAudioReencode: false, enablePbrConversion: false,
    });
  }
  for (const from of editions) {
    const to = from === 'java' ? 'bedrock' : 'java';
    const direction = from + '-to-' + to;
    await loadMappings('26.4.0', engine, direction);
    const candidates = [...catalogs[from]].filter(([path]) =>
      path.startsWith(prefixes[from]) && !/_(?:mers?|normal|heightmap)\.(png|tga)$/i.test(path));
    const result = { candidates: candidates.length, checks: 0, formatVariants: 0, outsideGeneratedTable: 0, classifications: {} };
    const tableKey = from === 'java' ? 'java_to_bedrock' : 'bedrock_to_java';
    const activeTable = getActiveMappings()[tableKey];
    const fallbackTable = getFallbackMappings()[tableKey];
    summary.directions[direction] = result;
    for (const [source, size] of candidates) for (const scale of [1, 2]) {
      const mapped = getTargetContext(source, direction);
      const lookup = from === 'java' ? source.replace(/^assets\/minecraft\//, 'assets/') : stem(source) + '.png';
      const inGeneratedTable = Object.hasOwn(activeTable, lookup) || Object.hasOwn(fallbackTable, lookup) ||
        Object.hasOwn(activeTable, source) || Object.hasOwn(fallbackTable, source);
      if (!inGeneratedTable) result.outsideGeneratedTable++;
      const expected = expectedTargets(source, from, mapped).map(path => {
        if (catalogs[to].has(path)) return path;
        const alternate = stem(path) + (/\.tga$/i.test(path) ? '.png' : '.tga');
        return catalogs[to].has(alternate) ? alternate : path;
      });
      const bytes = synthetic(size, scale, source);
      const targets = {};
      let classification;
      if (!bytes) classification = 'not-run-size-limit';
      else {
        const files = { ...metadata[from], [source]: bytes };
        for (const peer of from === 'java' ? peers(source) : []) {
          const peerSize = catalogs.java.get(peer);
          if (peer !== source && peerSize) {
            const image = synthetic(peerSize, scale, peer);
            if (image) files[peer] = image;
          }
        }
        const { buffer, report } = await convert(files, direction);
        const output = unzipSync(buffer);
        for (const path of expected) {
          const ext = /\.tga$/i.test(path) ? '.png' : '.tga';
          const alternate = stem(path) + ext;
          const actualPath = output[path] ? path : output[alternate] ? alternate : null;
          if (actualPath && actualPath !== path) result.formatVariants++;
          targets[path] = {
            vanilla: catalogs[to].get(path) ?? null,
            actual: actualPath ? dimensions(output[actualPath], actualPath) : null,
            actualPath,
            bedrockDirectRef: [...(refs.get(stem(to === 'bedrock' ? path : source)) ?? [])],
          };
        }
        const checks = Object.values(targets);
        classification = !checks.length ? 'outside-mapping' :
          checks.some(x => !x.vanilla) ? 'target-absent-in-vanilla' :
          checks.some(x => !x.actual) ? 'expected-output-missing' :
          checks.some(x => x.actual.some((n, i) => n !== x.vanilla[i] * scale)) ? 'scale-mismatch' :
          'dimensions-match-uv-unverified';
        const outcomes = report.details.filter(d => d.filename === source).map(d => ({
          status: d.status, output: d.outputPath, message: d.reason,
        }));
        rows.push({ direction, source, size, scale, classification, inGeneratedTable, targets, outcomes });
      }
      if (!bytes) rows.push({ direction, source, size, scale, classification });
      result.classifications[classification] = (result.classifications[classification] ?? 0) + 1;
      result.checks++;
    }
  }
  // A client descriptor is a candidate, not proof that a controller selects it.
  // Keep ties and shared paths. Never guess a model or alter the conversion table.
  const rank = v => {
    const [major, minor = 0, patch = 0] = String(v).split('.').map(Number);
    return major * 1e6 + minor * 1e3 + patch;
  };
  const eligible = clientEntityBindings.filter(m => rank(m.minEngine) <= rank(engine));
  const active = new Set();
  for (const id of identities) {
    const group = eligible.filter(m => m.identifier === id);
    const floor = Math.max(...group.map(m => rank(m.minEngine)));
    for (const m of group.filter(m => rank(m.minEngine) === floor)) {
      for (const t of Object.values(m.textures)) if (typeof t === 'string') active.add(stem(t));
    }
  }
  const retired = [...refs.keys()].filter(t => !active.has(t));
  // Probe every inactive path that can land on the same existing JE texture
  // as a current candidate. Include a skipped source's nominal mapping, so
  // adding a guard does not accidentally remove the regression case.
  const current = new Map();
  const inactive = [];
  for (const row of rows.filter(r => r.direction === 'bedrock-to-java' && r.scale === 1)) {
    const targets = row.outcomes?.map(o => o.output).filter(t => javaTextures.has(t)) ?? [];
    if (active.has(stem(row.source))) {
      for (const target of targets) {
        if (!current.has(target)) current.set(target, new Set());
        current.get(target).add(row.source);
      }
    } else {
      const nominal = getTargetContext(stem(row.source) + '.png', row.direction);
      for (const target of new Set([...targets, nominal])) {
        if (javaTextures.has(target)) inactive.push([row.source, target]);
      }
    }
  }
  const collisions = [];
  for (const [older, target] of inactive) for (const newer of current.get(target) ?? []) {
    const old = synthetic(bedrockTextures.get(older), 1, older, 33);
    const fresh = synthetic(bedrockTextures.get(newer), 1, newer, 77);
    if (!old || !fresh) continue;
    for (const reverse of [false, true]) {
      const pair = [[older, old], [newer, fresh]];
      const { buffer, report } = await convert({ ...metadata.bedrock, ...Object.fromEntries(reverse ? pair.reverse() : pair) }, 'bedrock-to-java');
      const bytes = unzipSync(buffer)[target];
      const tag = bytes && decodePngToRgbaSync(bytes)?.rgba[0];
      const winners = report.details.filter(d => d.status === 'converted' && d.outputPath === target).map(d => d.filename);
      collisions.push({ older, newer, target, reverse, retired: retired.includes(stem(older)), winners,
        result: tag === 77 && winners.length === 1 && winners[0] === newer ? 'current' : tag === 33 ? 'inactive' : 'unverified' });
    }
  }
  const staleOutputs = rows.filter(r => r.direction === 'java-to-bedrock' &&
    r.outcomes?.some(o => o.output && retired.includes(stem(o.output)))).map(r => r.source);
  summary.bindings = { active: active.size, retired: retired.length, staleOutputs: [...new Set(staleOutputs)],
    collisionChecks: collisions.length, inactiveWins: collisions.filter(c => c.result === 'inactive').length,
    unverified: collisions.filter(c => c.result === 'unverified').length };
  const faces = args.includes('--faces')
    ? await auditFaces({ sheets, geometry, roots, prefixes, image, metadata, convert }) : undefined;
  process.stdout.write(JSON.stringify({ summary, clientEntityBindings, rows, retired, collisions, faces }, null, 2) + '\n');
} finally {
  await vite.close();
}
