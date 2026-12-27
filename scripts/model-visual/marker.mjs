import { rigFor } from './rig.mjs';

// No game pixels. Colour encodes the part; asymmetric marks make inversions visible.
function cloth([x, y, z], part) {
  if (part === 'rail') return [0, 0, 0, 0];
  if (part !== 'cloth') {
    return [178 + Math.floor(x * 2), 92 + Math.floor(z * 2), 23 + Math.floor(4 * y), 255];
  }
  const i = Math.floor(x + 8), j = Math.floor(z + 16);
  if (y > 1.49) return [40, 70, 98, 255];
  if (y > -4.49) return [21, 77 + (j % 4) * 9, 120 + (i % 4) * 12, 255];
  if (j === 6 || j === 29 || i === 2 || i === 13) return [254, 191, 39, 255];
  if (j < 6) return [237, 248, 248, 255];
  if ((j > 16 && j < 25 && Math.abs(i - 8) <= (24 - j) / 2) ||
      (j >= 23 && j < 28 && i >= 7 && i <= 9)) return [254, 76, 91, 255];
  return [34 + (i < 3 ? 45 : 0), 93 + j, 213, 255];
}

const palette = {
  head: [246, 168, 48], ear: [249, 88, 91], mane: [169, 100, 238], neck: [64, 185, 169],
  nose: [211, 106, 64], body: [54, 134, 217], tail: [232, 110, 199],
  leg: [70, 190, 210], front: [70, 190, 210], rear: [70, 190, 210], hoof: [71, 77, 107],
};

function pigment(role, f, s, t, legacyFace, conflict) {
  if (role === 'bed') {
    return cloth(f.p.map((a, k) => a + f.du[k] * s + f.dv[k] * t), f.part);
  }
  if (role === 'magma') {
    // Each repeated legacy cell demands the same colour in the positive
    // control. Change only an independently addressable modern cap for the negative.
    const x = legacyFace.x + Math.floor(legacyFace.w * s);
    const y = legacyFace.y + Math.floor(legacyFace.h * t);
    if (conflict && f.part === 'ring1' && f.face === -2) return [82, 251, 129, 255];
    if (f.part === 'core') return [255, 235, 101, 255];
    if (y < 8) return [245, 58 + y * 15, 48 + x * 2, 255];
    return [(x % 8 === 1 ? 106 : 216) + (y % 3) * 12, 46 + (y % 6) * 22, 47 + (x % 4) * 12, 255];
  }
  if (s < 0.12 && t < 0.35) return [255, 236, 168, 255];
  return [...palette[f.part].map(c => Math.round(c * (0.73 + s * 0.23 + t * 0.04))), 255];
}

export function marker(rig, scale, conflict = false) {
  if (![1, 2, 3, 4, 8, 16].includes(scale)) throw new Error('Unsupported marker scale');
  const width = rig.width * scale, height = rig.height * scale;
  const rgba = new Uint8Array(width * height * 4);
  const legacy = rig.role === 'magma' ? rigFor(rig.role, true) : null;
  rig.faces.forEach((f, index) => {
    for (let y = 0; y < f.h * scale; y++) for (let x = 0; x < f.w * scale; x++) {
      const offset = 4 * ((f.y * scale + y) * width + f.x * scale + x);
      if (rgba[offset + 3]) continue;
      const s = (x + 0.5) / (f.w * scale), t = (y + 0.5) / (f.h * scale);
      rgba.set(pigment(rig.role, f, s, t, legacy?.faces[index], conflict), offset);
    }
  });
  return { width, height, rgba };
}
