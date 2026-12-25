// Run from the repository root. Only synthetic pixels enter the converter.
// node scripts/audit-cross-edition-mobs.mjs [java-id] [bedrock-id] > matrix.tsv
import { readFileSync } from 'node:fs';
import { createViteServer } from 'vitest/node';
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate';

const vite = await createViteServer({
  configFile: false, appType: 'custom', logLevel: 'silent',
  server: { middlewareMode: true, watch: null, ws: false },
});
const { convertBuffer } = await vite.ssrLoadModule('/src/lib/pack/convert-core.ts');
const { JAVA_VERSIONS, BEDROCK_VERSIONS } = await vite.ssrLoadModule('/src/lib/pack/versions.ts');
const { encodeRgbaToPngSync, encodeRgbaToTgaSync, decodeTgaToRgba, decodePngToRgbaSync, getPngDimensions } =
  await vite.ssrLoadModule('/src/lib/pack/processors/image.ts');
const prefixes = ['assets/minecraft/textures/entity/', 'textures/entity/'];
const samples = ['1.20.0', '1.20.50', '1.20.80', '1.21.0', '1.21.50', '1.26.50', '1.26.60', '1.26.70'];
const rows = readFileSync(new URL('cross-edition-mob-slots.tsv', import.meta.url), 'utf8')
  .trim().split('\n').slice(1).map(line => line.split('\t'));
const json = x => strToU8(JSON.stringify(x));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const [javaId, bedrockId] = process.argv.slice(2);
const javaIds = JAVA_VERSIONS.map(v => v.id).reverse();

function slot(cell, id, ids, prefix) {
  if (cell === '-') return;
  for (const item of cell.split(';')) {
    const [span, file] = item.split('=');
    const [first, last = first] = span.split('-');
    if (!ids.includes(first) || !ids.includes(last)) throw new Error('Unknown fixture version ' + span);
    if (ids.indexOf(id) < ids.indexOf(first) || ids.indexOf(id) > ids.indexOf(last)) continue;
    const [name, size] = file.split(',');
    const [width, height] = size.split('x').map(Number);
    return { path: prefix + name, width, height };
  }
}

// A path alone cannot distinguish the mount from the tack on the same sheet.
// Use an independent, visible control point for each shared layer.
function control(path) {
  if (/\/cat\/(?:cat_collar|[^/]+_tame)(_baby)?\.(?:png|tga)$/.test(path)) {
    return path.includes('_baby.') ? [7, 13, 92] : [26, 3, 92];
  }
  if (/\/(?:equipment\/strider_saddle\/saddle|strider\/strider_saddle|strider\/strider(?:_suffocated)?_saddled)\.png$/.test(path)) return [21, 6, 93];
  if (/\/equipment\/(?:horse|donkey|mule|skeleton_horse|zombie_horse|camel|camel_husk)_saddle\/saddle\.png$/.test(path) ||
      /^textures\/entity\/(?:horse2\/(?:donkey|mule|horse_(?:black|brown|chestnut|creamy|darkbrown|gray|white|skeleton|zombie))|camel\/camel|camel_husk\/camel_husk)\.png$/.test(path)) {
    return path.includes('camel') ? [98, 59, 91] : [40, 12, 91];
  }
}

function image({ path, width, height }, index, id) {
  const rgba = new Uint8Array(width * height * 4);
  // Compatible companion inputs. Shared fox faces must agree, and the
  // lamb's second half is unused. Vary masks independently of filenames.
  const fox = /\/fox\/(?:snow_)?fox(?:_snow)?(?:_sleep)?\.png$/.test(path);
  const pig = /\/pig\/(?:pig|temperate_pig|pig_temperate|pig_v3)\.png$/.test(path);
  const saddle = /\/(?:pig\/pig_saddle|equipment\/pig_saddle\/saddle|saddle_v2)\.png$/.test(path);
  const worn = path === 'textures/entity/pig/pig_saddle.png';
  const lamb = /\/sheep\/sheep(?:_wool)?_baby\./.test(path);
  const overlay = /_(?:eyes|collar|collar_baby|overlay)\.png$/.test(path);
  const legacyWolf = id === '1.20.0' || id === '1.20.50';
  const shared = /\/wolf\/wolf(?:_\w+)?_tame(?:_baby)?\.tga$/.test(path);
  const point = control(path);
  const plain = /^textures\/entity\/(?:cat|strider)\//.test(path);
  for (let p = 0; p < rgba.length; p += 4) {
    const x = (p / 4) % width, y = Math.floor(p / 4 / width);
    const marked = x === 5 && y === 6;
    rgba[p] = fox || lamb || (shared && marked) ? 12 : index % 251 + 1;
    rgba[p + 1] = x;
    rgba[p + 2] = y;
    let a = 255;
    if (pig || saddle) {
      const strap = saddle && x === 39 && y === (path.endsWith('saddle_v2.png') ? 47 : 23);
      rgba[p] = strap ? 97 : 76;
      if (saddle ? !worn && !strap : y >= 32) a = 0;
    }
    if (overlay && !marked) a = 0;
    if (lamb) {
      if (path.endsWith('.tga')) a = x < 15 ? 1 : 255;
      else if (x >= 32 || (path.endsWith('_wool_baby.png') && x < 15)) a = 0;
    }
    if (/\/(?:blaze|glow_squid(?:_baby)?)\.tga$/.test(path)) a = 90;
    if (path.endsWith('/phantom.tga') && marked) a = 18;
    if (/\/(?:enderman|spider|cave_spider)\.tga$/.test(path) && marked) a = 3;
    if (shared && !marked) a = legacyWolf ? 0 : path.endsWith('/wolf_tame.tga') ? 4 : 1;
    if (plain || point) rgba[p] = 27;
    if (point) {
      const [u, v, tag] = point;
      if (x === u && y === v) {
        rgba[p] = tag;
        a = 255;
      } else if (path.startsWith(prefixes[0])) a = 0;
      else if (tag === 92) a = width === 32 ? 1 : 4;
    }
    rgba[p + 3] = a;
  }
  return (path.endsWith('.tga') ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, rgba);
}

function pack(java, bedrock, from) {
  const id = from ? (samples.includes(bedrock.id) ? bedrock.id : bedrock.id === '1.26.71' ? '1.26.70' : '1.20.0') : java.id;
  const slots = rows.map(r => slot(r[from + 1], id, from ? samples : javaIds, prefixes[from]));
  const files = from
    ? { 'manifest.json': json({ format_version: 2, header: { name: 'Fixture', min_engine_version: bedrock.minEngineVersion } }) }
    : { 'pack.mcmeta': json({ pack: { description: 'Fixture', pack_format: java.packFormat } }) };
  for (const [i, asset] of slots.entries()) {
    if (asset && !files[asset.path]) files[asset.path] = image(asset, i, id);
  }
  return { slots, bytes: zipSync(files, { level: 0 }) };
}

async function check(java, bedrock, from, source, target) {
  const direction = from ? 'bedrock-to-java' : 'java-to-bedrock';
  const { buffer, report } = await convertBuffer(source.bytes.slice().buffer, from ? 'test.mcpack' : 'test.zip', {
    direction, javaVersionId: java.id, bedrockVersionId: bedrock.id, enableModelConversion: true,
    ...from ? { sourceBedrockVersionId: bedrock.id } : { sourceJavaVersionId: java.id },
  });
  const files = unzipSync(buffer);
  const read = p => JSON.parse(strFromU8(files[p]));
  const metadata = from ? read('pack.mcmeta').pack : read('manifest.json').header;
  const metaOK = from ? metadata.pack_format === java.packFormat &&
    (java.packFormat < 69 || (metadata.min_format === java.packFormat &&
      equal(metadata.max_format, java.packFormat === 97 ? [97, 1] : java.packFormat)))
    : equal(metadata.min_engine_version, bedrock.minEngineVersion);
  const listOK = from || equal(read('textures/textures_list.json'),
    Object.keys(files).filter(p => /^textures\/.*\.(?:png|tga)$/.test(p)).sort());
  const skipped = new Set(report.details.filter(d => d.status === 'skipped').map(d => d.filename));
  const pairedPaths = new Set(source.slots.filter((asset, i) => asset && target.slots[i]).map(asset => asset.path));
  const codes = source.slots.map((asset, index) => {
    if (rows[index][0][0] === '+') return '+';
    const expected = target.slots[index];
    if (!asset) return expected ? '<' : '-';
    if (!expected) return pairedPaths.has(asset.path) ? 'O' : skipped.has(asset.path) ? 'V' : '>';
    const { path, width, height } = expected;
    if (!files[path]) {
      if (files[path.replace(/\.(?:png|tga)$/, path.endsWith('.png') ? '.tga' : '.png')]) return 'E';
      return skipped.has(asset.path) ? 'S' : 'X';
    }
    const size = path.endsWith('.tga') ? decodeTgaToRgba(files[path]) : getPngDimensions(files[path]);
    if (size?.width === width && size.height === height) {
      const point = control((from ? expected : asset).path);
      if (point) {
        const [u, v, tag] = point;
        const pixels = (path.endsWith('.tga') ? size : decodePngToRgbaSync(files[path]))?.rgba;
        const p = (v * width + u) * 4;
        if (!pixels || pixels[p] !== tag || pixels[p + 1] !== u || pixels[p + 2] !== v || pixels[p + 3] !== 255) return 'M';
      }
      return '=';
    }
    if (rows[index][0] === 'ghast' && samples.includes(bedrock.id) &&
        size?.width === asset.width && size.height === asset.height &&
        size.width % 64 === 0 && size.width === 2 * size.height) return 'R';
    return 'D';
  }).join('');
  const sourceKind = !samples.includes(bedrock.id) ? 'proxy' : javaIds.indexOf(java.id) < javaIds.indexOf('1.14.0') ? 'legacy' : 'indexed';
  console.log([java.id, bedrock.id, direction, sourceKind, +metaOK, +listOK, report.errorCount, codes].join('\t'));
  if (!metaOK || !listOK || report.errorCount) process.exitCode = 1;
}

try {
  const selected = (all, id) => all.filter(x => !id || x.id === id);
  const java = selected(JAVA_VERSIONS, javaId);
  const bedrock = selected(BEDROCK_VERSIONS, bedrockId);
  if (!java.length || !bedrock.length) throw new Error('Invalid version ID');
  console.log('java\tbedrock\tdirection\treference\tmetadata\tlist\terrors\troles');
  const bedrockPacks = bedrock.map(v => pack(null, v, 1));
  for (const j of java) {
    const input = pack(j, null, 0);
    for (const [index, b] of bedrock.entries()) {
      await check(j, b, 0, input, bedrockPacks[index]);
      await check(j, b, 1, bedrockPacks[index], input);
    }
  }
} finally {
  await vite.close();
}
