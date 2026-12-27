// CPU orthographic depth buffer. Resolve UV on the target mesh even if a
// ZIP contains a source-sized image. Never resize input to make a test pass.
export const views = {
  front: [0.62, -0.65, -1], rear: [-0.78, -0.42, 1], top: [0, -1, 0], underside: [-0.58, 1, -0.51],
};
export const frame = [296, 212];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => a.map(v => v / Math.hypot(...a));
const light = unit([0.22, -1, -0.45]);
function texel(rig, image, u, v) {
  const x = Math.floor(u * image.width / rig.width);
  const y = Math.floor(v * image.height / rig.height);
  return (y * image.width + x) * 4;
}

export function render(rig, image, view) {
  const [width, height] = frame, k = height / rig.field;
  const rgba = new Uint8Array(width * height * 4);
  const depth = new Float64Array(width * height).fill(-Infinity);
  const eye = unit(views[view]);
  const right = view === 'top' ? [1, 0, 0] : unit([-eye[2], 0, eye[0]]);
  const down = [eye[1] * right[2], eye[2] * right[0] - eye[0] * right[2], -eye[1] * right[0]].map(v => -v);
  const project = p => [dot(p, right) * k, dot(p, down) * k, dot(p, eye)];
  for (const f of rig.faces) {
    if (!image || dot(f.normal, eye) <= 1e-8) continue;
    const [x, y, z] = project(f.p), [ax, ay, az] = project(f.du), [bx, by, bz] = project(f.dv);
    const det = ax * by - ay * bx;
    const brightness = 0.62 + 0.38 * Math.max(0, dot(light, f.normal));
    const x0 = x + width / 2, y0 = y + height / 2;
    const left = Math.max(0, Math.floor(x0 + Math.min(0, ax) + Math.min(0, bx)));
    const top = Math.max(0, Math.floor(y0 + Math.min(0, ay) + Math.min(0, by)));
    const endX = Math.min(width, x0 + Math.max(0, ax) + Math.max(0, bx));
    const endY = Math.min(height, y0 + Math.max(0, ay) + Math.max(0, by));
    for (let py = top; py < endY; py++) for (let px = left; px < endX; px++) {
      const dx = px + 0.5 - x0, dy = py + 0.5 - y0;
      const s = (dx * by - dy * bx) / det, t = (dy * ax - dx * ay) / det;
      if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
      const i = py * width + px, distance = z + s * az + t * bz;
      if (distance < depth[i]) continue;
      const q = texel(rig, image, f.x + s * f.w, f.y + t * f.h);
      if (image.rgba[q + 3] < 26) continue;
      depth[i] = distance;
      for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(image.rgba[q + c] * brightness);
      rgba[i * 4 + 3] = image.rgba[q + 3];
    }
  }
  return { width, height, rgba };
}

// Include the hidden faces. Repeated samples of the same atlas cell count
// once per face here; reporting only projected pixel differences misses them.
export function compare(rig, expected, actual) {
  if (!actual) return { status: 'missing' };
  const scale = expected.width / rig.width;
  let samples = 0, different = 0, holes = 0;
  const mismatches = {};
  for (const f of rig.faces) {
    const before = different;
    for (let y = 0; y < f.h * scale; y++) for (let x = 0; x < f.w * scale; x++) {
      const u = f.x + (x + 0.5) / scale, v = f.y + (y + 0.5) / scale;
      const i = texel(rig, expected, u, v), j = texel(rig, actual, u, v);
      samples++;
      if (expected.rgba[i + 3] && !actual.rgba[j + 3]) holes++;
      for (let c = 0; c < 4; c++) if (expected.rgba[i + c] !== actual.rgba[j + c]) {
        different++;
        break;
      }
    }
    if (different > before) mismatches[f.part + '/' + f.face] = (mismatches[f.part + '/' + f.face] ?? 0) + different - before;
  }
  const size = actual.width === expected.width && actual.height === expected.height;
  return { status: size && !different ? 'marker-match' : 'mismatch', size, samples, different, holes, mismatches };
}
