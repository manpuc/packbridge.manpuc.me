// Local-only audit for identity UV transfers. Inspect only the requested
// color sheets. The converter receives synthetic pixels, never the originals.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';

// Bedrock cuboid net. Shared cells retain one ID, but each face instance is
// counted. This measures coverage, not the Java renderer's winding or pose.
function faceMask(model, width, height) {
  const mask = new Uint8Array(width * height);
  let faces = 0;
  for (const bone of model.bones ?? []) for (const cube of bone.cubes ?? []) {
    if (!Array.isArray(cube.uv) || cube.uv.length !== 2 || cube.size?.length !== 3 ||
        ![...cube.uv, ...cube.size].every(n => Number.isInteger(n) && n >= 0)) return null;
    const [u, v] = cube.uv;
    const [w, h, d] = cube.size;
    for (const [x, y, dx, dy] of [
      [u + d, v, w, d], [u + d + w, v, w, d],
      [u, v + d, d, h], [u + d, v + d, w, h],
      [u + d + w, v + d, d, h], [u + 2 * d + w, v + d, w, h],
    ]) {
      if (!dx || !dy) continue;
      if (x + dx > width || y + dy > height) return null;
      faces++;
      for (let row = y; row < y + dy; row++) {
        for (let col = x; col < x + dx; col++) mask[row * width + col] ||= faces;
      }
    }
  }
  return faces ? { mask, faces } : null;
}

// 20 bits identify the pixel, including high-resolution tile boundaries.
// The other four bits identify the face modulo 15 (zero is the margin).
function marker(mask, width, height, scale, alpha) {
  const w = width * scale, h = height * scale;
  const bytes = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const id = mask[Math.floor(y / scale) * width + Math.floor(x / scale)];
    const i = (y * w + x) * 4;
    bytes[i] = x;
    bytes[i + 1] = y;
    bytes[i + 2] = (x >> 8) | ((y >> 8) << 2) | ((id ? 1 + id % 15 : 0) << 4);
    bytes[i + 3] = id && (x + y) % 13 ? alpha : 0;
  }
  return bytes;
}

export async function auditFaces({ sheets, geometry, roots, prefixes, image, metadata, convert }) {
  const results = [];
  for (const [je, be, name] of sheets) {
    const model = geometry.get('geometry.' + name);
    const width = model?.description?.texture_width ?? model?.texturewidth;
    const height = model?.description?.texture_height ?? model?.textureheight;
    const grid = width > 0 && height > 0 && width <= 64 && height <= 64 && faceMask(model, width, height);
    const path = { java: prefixes.java + je + '.png', bedrock: prefixes.bedrock + be + (be === 'blaze' ? '.tga' : '.png') };
    const row = { path, geometry: name, status: 'unverified', checks: [] };
    results.push(row);
    if (!grid) continue;
    async function read(edition) {
      const bytes = await readFile(resolve(roots[edition], path[edition])).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      return bytes && image.decodeImageToRgbaSync(bytes);
    }
    const a = await read('java'), b = await read('bedrock');
    if (![a, b].every(sheet => sheet?.width === width && sheet.height === height)) continue;
    let cells = 0, rgbDifferences = 0, alphaDifferences = 0;
    for (const [i, id] of grid.mask.entries()) if (id) {
      cells++;
      const p = i * 4;
      if (a.rgba[p + 3] !== b.rgba[p + 3]) alphaDifferences++;
      if ([0, 1, 2].some(c => a.rgba[p + c] !== b.rgba[p + c])) rgbDifferences++;
    }
    row.sample = { faces: grid.faces, cells, rgbDifferences, alphaDifferences };
    for (const scale of [1, 2, 3, 4, 8, 16]) {
      const w = width * scale, h = height * scale;
      const java = marker(grid.mask, width, height, scale, 255);
      const bedrock = be === 'blaze' ? marker(grid.mask, width, height, scale, 90) : java;
      for (const from of ['java', 'bedrock']) {
        const to = from === 'java' ? 'bedrock' : 'java';
        const encode = path[from].endsWith('.tga') ? image.encodeRgbaToTgaSync : image.encodeRgbaToPngSync;
        const files = { ...metadata[from], [path[from]]: encode(w, h, from === 'java' ? java : bedrock) };
        const { buffer, report } = await convert(files, from + '-to-' + to);
        const bytes = unzipSync(buffer)[path[to]];
        const actual = bytes && image.decodeImageToRgbaSync(bytes);
        const winners = report.details.filter(d => d.status === 'converted' && d.outputPath === path[to]);
        const ok = actual?.width === w && actual.height === h && winners.length === 1 &&
          winners[0].filename === path[from] && Buffer.from(actual.rgba).equals(to === 'java' ? java : bedrock);
        row.checks.push({ from, scale, ok });
      }
    }
    row.status = row.checks.every(c => c.ok) ? 'synthetic-transfer-matches' : 'mismatch';
  }
  return results;
}
