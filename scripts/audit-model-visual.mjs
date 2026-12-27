// Run from the project root. See docs/model-visual.md for Worker replay.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createViteServer } from 'vitest/node';
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate';
import { rigFor } from './model-visual/rig.mjs';
import { marker } from './model-visual/marker.mjs';
import { compare, render, views } from './model-visual/render.mjs';

const { values } = parseArgs({ options: {
  out: { type: 'string' }, scale: { type: 'string', default: '2' }, downloads: { type: 'string' }, strict: { type: 'boolean' },
} });
if (!values.out) throw new Error('Specify a new directory via --out');
const scale = Number(values.scale);
const out = resolve(values.out);
mkdirSync(out);
const write = (name, data) => writeFileSync(join(out, name), data, { flag: 'wx' });
const json = data => strToU8(JSON.stringify(data));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const server = await createViteServer({
  configFile: false, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, watch: null, ws: false },
});
try {
  const { convertBuffer } = await server.ssrLoadModule('/src/lib/pack/convert-core.ts');
  const { encodeRgbaToPngSync, decodePngToRgbaSync } =
    await server.ssrLoadModule('/src/lib/pack/processors/image.ts');
  const png = a => encodeRgbaToPngSync(a.width, a.height, a.rgba);
  const rows = [], cards = [];
  const source = values.downloads ? 'Worker ZIP / matching local fixture' : 'convertBuffer';
  const cases = [
    ['bed', false, ['bed']],
    ['compatible', true, ['magma', 'donkey', 'zombie_horse']],
    ['conflict', true, ['magma']],
    ['beta-off', false, ['magma', 'donkey', 'zombie_horse']],
  ];

  for (const [name, beta, subjects] of cases) {
    const bed = name === 'bed';
    const version = bed ? 'BE 1.26.70' : 'JE 26.4';
    const options = {
      direction: bed ? 'bedrock-to-java' : 'java-to-java', javaVersionId: '1.12.2',
      ...bed ? { sourceBedrockVersionId: '1.26.70' } : { sourceJavaVersionId: '26.4.0' },
      enableGuiConversion: false, enableModelConversion: beta, enablePbrConversion: false, enableAudioReencode: false,
    };
    const entries = bed ? { 'manifest.json': json({
      format_version: 2, header: { name, description: name, min_engine_version: [1, 26, 70],
        uuid: '66eb091d-b8fb-44a3-9771-f3ff43195554', version: [1, 0, 0] },
      modules: [{ type: 'resources', uuid: '3c7e16ef-a435-43ae-a731-b7c171b533b2', version: [1, 0, 0] }],
    }) } : { 'pack.mcmeta': json({ pack: { description: name, min_format: [104, 0], max_format: [104, 0] } }) };
    for (const role of subjects) {
      const rig = rigFor(role, false);
      entries[rig.path] = png(marker(rig, scale, name === 'conflict'));
    }
    const input = zipSync(entries, { level: 0 });
    const filename = name + (bed ? '.mcpack' : '.zip');
    write(filename, input);
    const { buffer, report } = await convertBuffer(input.slice().buffer, filename, options);
    const direct = buffer ? new Uint8Array(buffer) : null;
    const paths = new Set(['pack.mcmeta', ...subjects.map(role => rigFor(role, true).path)]);
    function open(bytes) {
      if (!bytes) return {};
      const seen = new Set();
      return unzipSync(bytes, { filter(entry) {
        if (!paths.has(entry.name)) return false;
        if (seen.has(entry.name) || entry.originalSize > 20 * 1024 ** 2) throw new Error('Unexpected probe entry');
        seen.add(entry.name);
        return true;
      } });
    }
    let bytes = direct;
    const zipname = name + '.output.zip';
    if (values.downloads) {
      const path = join(values.downloads, zipname);
      if (statSync(path).size > 32 * 1024 ** 2) throw new Error('Unexpected download size');
      bytes = new Uint8Array(readFileSync(path));
    } else if (bytes) write(zipname, bytes);
    const files = open(bytes), expectedFiles = values.downloads ? open(direct) : files;
    // Never render unrelated uploads. Worker reports are not embedded in the
    // ZIP, so attach reasons only from a replay with identical marker bytes.
    for (const key of paths) {
      if (key === 'pack.mcmeta') continue;
      if (files[key] || expectedFiles[key]) {
        if (!files[key] || !expectedFiles[key] || hash(files[key]) !== hash(expectedFiles[key])) {
          throw new Error('Worker and replay disagree on ' + key);
        }
      }
    }
    const format = files['pack.mcmeta'] ? JSON.parse(strFromU8(files['pack.mcmeta'])).pack?.pack_format : null;
    const manifest = {
      name, source, scale, input: filename, output: zipname, options, format,
      inputSha256: hash(input), outputSha256: bytes && hash(bytes), replay: report, roles: [],
    };
    for (const role of subjects) {
      const src = rigFor(role, false), dst = rigFor(role, true);
      const original = decodePngToRgbaSync(entries[src.path]);
      const result = files[dst.path] ? decodePngToRgbaSync(files[dst.path]) : null;
      const control = marker(dst, scale);
      const metrics = compare(dst, control, result);
      const detail = report.details.find(d => d.filename === src.path);
      const ok = format === 3 && metrics.status === 'marker-match' && !detail?.warning && detail?.status === 'converted';
      if (!ok && values.strict) process.exitCode = 1;
      const dimensions = result ? result.width + ' × ' + result.height : 'missing';
      manifest.roles.push({
        role, inputPath: src.path, targetPath: dst.path, dimensions, metrics, ok,
        pngSha256: files[dst.path] && hash(files[dst.path]), referenceSha256: hash(png(control)),
      });
      console.log([name, role, dimensions, metrics.status, 'holes=' + (metrics.holes ?? '?'), detail?.reason || ''].join(' '));
      for (const spread of role === 'magma' ? [false, true] : [false]) {
        const title = role + ' · ' + (name === 'compatible' && role !== 'magma' ? 'beta-on' : name) + (spread ? ' · separated' : '');
        const figures = [];
        for (const view of Object.keys(views)) {
          for (const [id, mesh, image] of [
            ['input', rigFor(role, false, spread), original],
            ['output', rigFor(role, true, spread), result],
            ['control', rigFor(role, true, spread), control],
          ]) {
            const file = [name, role, spread ? 'open' : 'rest', view, id].join('-') + '.png';
            write(file, png(render(mesh, image, view)));
            figures.push('<img src="' + file + '" alt="' + file + '" title="' + view + '">');
          }
        }
        const status = ok ? 'MARKER MATCH' : 'REVIEW';
        cards.push('<section id="' + name + '-' + role + (spread ? '-open' : '') + '"><header>' + title +
          '<b class="' + status.split(' ')[0] + '">' + status + '</b></header><p>' +
          dimensions + ' · ' + (metrics.different ?? '—') + ' differing face samples · ' +
          (metrics.holes ?? '—') + ' transparent gaps · ' + name + '.output.zip</p><div><strong>' +
          version + ' / input</strong><strong>JE 1.12.2 / output</strong><strong>JE 1.12.2 / reference rig</strong>' +
          figures.join('') + '</div><small>Front · rear · top · underside / synthetic diagnostic, not in-game</small></section>');
      }
    }
    rows.push(manifest);
  }
  write('audit.json', JSON.stringify({ views, rows }, null, 2));
  write('index.html', `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>PackBridge · Model checks</title><style>
body{background:#e7edf4;color:#1e3348;font:15px system-ui;margin:0}
section{margin:22px auto;padding:22px 24px;background:white;width:904px;break-inside:avoid}
header{font-size:22px;font-weight:650}b{float:right;font-size:13px;letter-spacing:1px;padding:6px 10px}
.MARKER{color:#11685c;background:#dcf6ee}.REVIEW{color:#9c3817;background:#fff0e7}
div{display:grid;grid-template-columns:repeat(3,296px);gap:8px;text-align:center}
p,small{color:#526577;font-variant-numeric:tabular-nums}small{display:block;margin-top:12px}
img{background:repeating-conic-gradient(#e1e9ee 0% 25%,#f0f5f9 0% 50%) 0 0/24px 24px}
</style>` + cards.join(''));
} finally {
  await server.close();
}
