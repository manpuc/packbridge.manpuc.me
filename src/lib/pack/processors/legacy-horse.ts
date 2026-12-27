import { boxFaces, type Face } from './box-faces';
import { decodePngToRgbaSync, encodeRgbaToPngSync, getPngDimensions, MAX_IMAGE_PIXELS } from './image';

// Java 26.4 -> 1.12.2 only. See docs/legacy-horse-faces.md for the two
// independent nets, the exterior approximation and the unrepresented faces.
export function projectLegacyHorse(bytes: Uint8Array, longEars: boolean, markings: boolean) {
  const dims = getPngDimensions(bytes);
  if (!dims || dims.width !== dims.height || dims.width % 64 || bytes[24] > 8) return;
  const scale = dims.width / 64;
  const width = 128 * scale;
  if (width * width > MAX_IMAGE_PIXELS) return;
  const image = decodePngToRgbaSync(bytes);
  if (!image || image.width !== dims.width || image.height !== dims.height) return;
  const { rgba, width: stride } = image;
  // In the separate-equipment layout there is no skin above the ears.
  // In particular, don't try to double an already-legacy 128-square sheet.
  for (let i = 3; i < 12 * scale * stride * 4; i += 4) if (rgba[i]) return;

  const out = new Uint8Array(width * width * 4);
  let visible = 0;
  // Keep centres in half-pixel units until the last division. At 3× a
  // mirrored normalized U can round just below an exact texel boundary.
  type UV = (u: number, v: number, width: number, height: number) => Face;
  const direct: UV = (u, v, w, h) => [u, v, w, h];
  function face([x, y, w, h]: Face, [a, b, sw, sh]: Face, uv = direct) {
    for (let j = 0; j < h * scale; j++) for (let i = 0; i < w * scale; i++) {
      const [u, v, du, dv] = uv(i + 0.5, j + 0.5, w * scale, h * scale);
      const sx = a * scale + Math.floor(u * sw * scale / du);
      const sy = b * scale + Math.floor(v * sh * scale / dv);
      const src = (sy * stride + sx) * 4;
      const dst = ((y * scale + j) * width + x * scale + i) * 4;
      for (let c = 0; c < 4; c++) out[dst + c] = rgba[src + c];
      if (rgba[src + 3]) visible++;
    }
  }
  function box(to: Face[], from: Face[]) {
    const start = visible;
    to.forEach((f, i) => face(f, from[i]));
    return visible > start;
  }

  const body = box(boxFaces([0, 34], 10, 10, 24), boxFaces([0, 32], 10, 10, 22));
  const head = box(boxFaces([0, 0], 5, 5, 7), boxFaces([0, 13], 6, 5, 7));
  if (!markings && (!body || !head)) return;
  box(boxFaces([0, 12], 4, 14, 8), boxFaces([0, 35], 4, 12, 7));
  box(boxFaces([58, 0], 2, 16, 4), boxFaces([56, 36], 2, 16, 2));
  // Both ears sample a single rect in each sheet.
  if (longEars) box(boxFaces([0, 12], 2, 7, 1), boxFaces([0, 12], 2, 7, 1));
  else box(boxFaces([0, 0], 2, 3, 1), boxFaces([19, 16], 2, 3, 1));

  // The old renderer exposes the rim of each cut, especially the top of
  // the wider hoof. Extend the nearest side of this piece at the cut,
  // including its alpha. No independent joint artwork exists in this net.
  function edge(part: Face[], cap: 0 | 1 | 3 | 5) {
    const [x, y, w, h] = part[cap];
    const xmax = w * scale - 1, ymax = part[2][3] * scale - 1, zmax = part[2][2] * scale - 1;
    for (let j = 0; j < h * scale; j++) for (let i = 0; i <= xmax; i++) {
      const u = cap === 5 ? xmax - i : i;
      const v = cap === 0 ? 0 : cap === 1 ? ymax : j;
      const z = cap === 3 ? 0 : cap === 5 ? zmax : zmax - j;
      const side = Math.min(u, xmax - u) < Math.min(j, h * scale - 1 - j)
        ? u * 2 < xmax ? 2 : 4
        : cap < 2 ? z * 2 < zmax ? 3 : 5 : v * 2 < ymax ? 0 : 1;
      const s = side === 2 ? zmax - z : side === 4 ? z : side === 5 ? xmax - u : u;
      const t = side < 2 ? zmax - z : v;
      const [a, b] = part[side];
      const src = ((b * scale + t) * width + a * scale + s) * 4;
      const dst = ((y * scale + j) * width + x * scale + i) * 4;
      out.copyWithin(dst, src, src + 4);
    }
  }

  // Split along the long axis. Mirror the shared left leg around X.
  function split(from: Face[], parts: Face[][], mirror = false) {
    const length = parts.reduce((sum, part) => sum + part[3][3], 0);
    let start = 0;
    for (const [i, part] of parts.entries()) {
      const cap: UV = (u, v, w, h) => [mirror ? w - u : u, v, w, h];
      if (!i) face(part[0], from[0], cap);
      if (i === parts.length - 1) face(part[1], from[1], cap);
      for (const side of [2, 3, 4, 5]) {
        const donor = mirror && (side === 2 || side === 4) ? 6 - side : side;
        face(part[side], from[donor], (u, v, w) => [mirror ? w - u : u, start * scale + v, w, length * scale]);
      }
      if (i) edge(part, 0);
      if (i < parts.length - 1) edge(part, 1);
      start += part[3][3];
    }
  }
  split(boxFaces([0, 25], 4, 5, 5), [boxFaces([24, 18], 4, 3, 6), boxFaces([24, 27], 4, 2, 5)]);
  const leg = boxFaces([48, 21], 4, 11, 4);
  for (const x of [44, 60]) {
    split(leg, [boxFaces([x, 29], 3, 8, 4), boxFaces([x, 41], 3, 5, 3), boxFaces([x, 51], 4, 3, 4)], x === 44);
  }
  for (const x of [78, 96]) {
    split(leg, [boxFaces([x, 29], 4, 9, 5), boxFaces([x, 43], 3, 5, 3), boxFaces([x, 51], 4, 3, 4)], x === 78);
  }

  // Modern tail runs down Y, old pieces along +Z at 0, 3 and 9.
  // The last two overlap along the shaft by one logical texel.
  const tail = boxFaces([42, 36], 3, 14, 4);
  function segment(part: Face[], start: number) {
    const offset = start * scale, total = 16 * scale;
    face(part[0], tail[5], (u, v, w, h) => [w - u, offset + h - v, w, total]);
    face(part[1], tail[3], (u, v, w, h) => [u, offset + h - v, w, total]);
    face(part[2], tail[2], (u, v, w, h) => [v, offset + w - u, h, total]);
    face(part[4], tail[4], (u, v, w, h) => [h - v, offset + u, h, total]);
    if (start === 0) face(part[3], tail[0]);
    else edge(part, 3);
    if (start === 9) face(part[5], tail[1], (u, v, w, h) => [w - u, v, w, h]);
    else edge(part, 5);
  }
  segment(boxFaces([44, 0], 2, 2, 3), 0);
  segment(boxFaces([38, 7], 3, 4, 7), 3);
  segment(boxFaces([24, 3], 3, 4, 7), 9);
  return visible ? encodeRgbaToPngSync(width, width, out) : undefined;
}
