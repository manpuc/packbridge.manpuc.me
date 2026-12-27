// Independent, static measuring rigs. Source bindings, pose limits and the
// reference status of each generation are in docs/model-visual.md.
// X right, Y down, Z towards the back. Sizes and UV spans are logical texels.
export const roles = {
  bed: 'bed/blue',
  magma: 'slime/magmacube',
  zombie_horse: 'horse/horse_zombie',
  donkey: 'horse/donkey',
};

const offset = (point, origin) => point.map((x, i) => x + origin[i]);
function swivel([x, y, z], pitch, roll = 0) {
  const a = pitch * Math.PI / 180, b = roll * Math.PI / 180;
  const dy = y * Math.cos(a) - z * Math.sin(a);
  return [x * Math.cos(b) - dy * Math.sin(b), x * Math.sin(b) + dy * Math.cos(b), y * Math.sin(a) + z * Math.cos(a)];
}

// Sample the actual box net, not a billboard. Signed axes for the face
// normal, increasing U, increasing V also cover the reflected bottom cap.
function box(rig, part, uv, size, transform, omit = []) {
  const [w, h, d] = size;
  for (const [n, a, b, x, y] of [
    [-2, 1, -3, d, 0], [2, 1, -3, d + w, 0],
    [-1, -3, 2, 0, d], [-3, 1, 2, d, d], [1, 3, 2, d + w, d], [3, -1, 2, 2 * d + w, d],
  ]) {
    if (omit.includes(n)) continue;
    const point = (s, t, front = 1) => {
      const p = [0, 0, 0];
      for (const [axis, fraction] of [[n, front], [a, s], [b, t]]) {
        const index = Math.abs(axis) - 1;
        p[index] = size[index] * (axis < 0 ? 1 - fraction : fraction);
      }
      return transform(p);
    };
    const p = point(0, 0);
    const relative = q => q.map((v, i) => v - p[i]);
    rig.faces.push({
      part, face: n, x: uv[0] + x, y: uv[1] + y, w: size[Math.abs(a) - 1], h: size[Math.abs(b) - 1],
      p, du: relative(point(1, 0)), dv: relative(point(0, 1)), normal: relative(point(0, 0, 0)).map(v => -v / size[Math.abs(n) - 1]),
    });
  }
}

function bed(rig, legacy) {
  const world = ([x, y, z]) => [x - 8, z - 4.5, y - 16];
  if (legacy) {
    box(rig, 'cloth', [0, 0], [16, 16, 6], world, [2]);
    box(rig, 'cloth', [0, 22], [16, 16, 6], p => world(offset(p, [0, 16, 0])), [-2]);
  } else {
    box(rig, 'cloth', [0, 0], [16, 32, 6], world);
    // Optional support strips are empty on the marker. No Java equivalent.
    for (const s of [0, 1]) {
      box(rig, 'rail', [38, 2 + 36 * s], [10, 1, 3], p => world(offset(p, [3, 31 * s, 6])));
      box(rig, 'rail', [44 + 8 * s, 6], [1, 26, 3], p => world(offset(p, [15 * s, 3, 6])));
    }
  }
  for (let corner = 0; corner < 4; corner++) {
    const j = [1, 3, 0, 2][corner], right = corner % 2, foot = corner >= 2;
    const uv = legacy ? [50, 6 * j] : [right * 12, foot ? 44 : 38];
    box(rig, 'leg' + corner, uv, [3, 3, 3], p => {
      const local = p.map(x => x - 1.5);
      const rotated = legacy ? swivel(local, 90, [0, 90, -90, 180][j]) : local;
      return world(offset(rotated, [right * 13 + 1.5, foot ? 30.5 : 1.5, 7.5]));
    });
  }
}

function magma(rig, legacy, spread) {
  const uv = legacy
    ? [[0, 0], [0, 1], [24, 10], [24, 19], [0, 4], [0, 5], [0, 6], [0, 7], [0, 16]]
    : [[0, 0], [0, 9], [0, 18], [0, 27], [32, 0], [32, 9], [32, 18], [32, 27], [24, 40]];
  for (let i = 0; i < 8; i++) {
    box(rig, 'ring' + i, uv[i], [8, 1, 8], p => offset(p, [-4, (i - 3.5) * (spread ? 2.5 : 1) - 0.5, -4]));
  }
  box(rig, 'core', uv[8], [4, 4, 4], p => offset(p, [-2, -2, -2]));
}

// Group by role instead of trying to morph a four-leg mesh into the old
// twelve leg sections. These probes have no saddle, armour, cargo or rider.
function equine(rig, legacy, donkey) {
  function add(role, uv, size, start, pivot = [0, 0, 0], pitch = 0, roll = 0, mirror = false) {
    box(rig, role, uv, size, ([x, y, z]) => {
      const q = offset([mirror ? size[0] - x : x, y, z], start);
      return offset(swivel(q, pitch, roll), offset(pivot, [0, -8, 0]));
    });
  }
  if (legacy) {
    add('body', [0, 34], [10, 10, 24], [-5, 3, -10]);
    const tail = [0, 3, 14], head = [0, 4, -10];
    add('tail', [44, 0], [2, 2, 3], [-1, -1, 0], tail, -65);
    add('tail', [38, 7], [3, 4, 7], [-1.5, -2, 3], tail, -65);
    add('tail', [24, 3], [3, 4, 7], [-1.5, -4.5, 9], tail, -80);
    add('head', [0, 0], [5, 5, 7], [-2.5, -10, -1.5], head, 30);
    add('nose', [24, 18], [4, 3, 6], [-2, -10, -7], [0, 3.95, -10], 30);
    add('nose', [24, 27], [4, 2, 5], [-2, -7, -6.5], head, 30);
    add('neck', [0, 12], [4, 14, 8], [-2.05, -9.8, -2], head, 30);
    add('mane', [58, 0], [2, 16, 4], [-1, -11.5, 5], head, 30);
    for (const left of [true, false]) {
      const sign = left ? 1 : -1;
      if (donkey) add('ear', [0, 12], [2, 7, 1], [left ? -2 : 0, -16, 4], head, 30, 15 * sign);
      else add('ear', [0, 0], [2, 3, 1], [sign * 1.45 - 1, -12, 4], head, 30);
      const x = sign * 3.5, rear = left ? 78 : 96, front = left ? 44 : 60;
      add('rear', [rear, 29], [4, 9, 5], [x - 2, 7, 8.5]);
      add('rear', [rear, 43], [3, 5, 3], [x - 1.5, 16, 9.5]);
      add('hoof', [rear, 51], [4, 3, 4], [x - 2, 21.1, 9]);
      add('front', [front, 29], [3, 8, 4], [sign * 3.6 - 1.5, 8, -10.1]);
      add('front', [front, 41], [3, 5, 3], [sign * 3.6 - 1.5, 16, -9.6]);
      add('hoof', [front, 51], [4, 3, 4], [sign * 3.6 - 2, 21.1, -10.1]);
    }
  } else {
    const head = [0, 4, -12];
    add('body', [0, 32], [10, 10, 22], [-5, 3, -12]);
    add('tail', [42, 36], [3, 14, 4], [-1.5, 0, 0], [0, 6, 7], 30);
    add('head', [0, 13], [6, 5, 7], [-3, -11, -2], head, 30);
    add('nose', [0, 25], [4, 5, 5], [-2, -11, -7], head, 30);
    add('neck', [0, 35], [4, 12, 7], [-2.05, -6, -2], head, 30);
    add('mane', [56, 36], [2, 16, 2], [-1, -11, 5.01], head, 30);
    for (const left of [true, false]) {
      const sign = left ? 1 : -1;
      if (donkey) {
        box(rig, 'ear', [0, 12], [2, 7, 1], p => {
          const tip = swivel(offset(p, [-1, -7, 0]), 15, 15 * sign);
          return offset(swivel(offset(tip, [1.25 * sign, -10, 4]), 30), [0, -4, -12]);
        });
      } else add('ear', [19, 16], [2, 3, 1], [sign * 1.55 - 1, -13, 4], head, 30);
      for (const rear of [true, false]) {
        add('leg', [48, 21], [4, 11, 4], [3 * sign - 2, 12.99, rear ? 6 : -13.9], [0, 0, 0], 0, 0, left);
      }
    }
  }
}

export function rigFor(role, legacy, spread = false) {
  if (!Object.hasOwn(roles, role)) throw new Error('Unknown diagnostic role');
  const horse = role === 'donkey' || role === 'zombie_horse';
  const size = horse && legacy ? 128 : 64;
  const rig = {
    role, legacy, width: size, height: role === 'magma' && legacy ? 32 : size, faces: [],
    path: (role === 'bed' && !legacy ? '' : 'assets/minecraft/') + 'textures/entity/' + roles[role] + '.png',
    field: horse ? 54 : role === 'bed' ? 36 : spread ? 26 : 16,
  };
  if (role === 'bed') bed(rig, legacy);
  else if (horse) equine(rig, legacy, role === 'donkey');
  else magma(rig, legacy, spread);
  return rig;
}
