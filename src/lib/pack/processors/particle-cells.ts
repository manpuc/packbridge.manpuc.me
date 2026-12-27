import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';

// Reference coordinates only. See docs/scene-sheets.md for the versioned
// differences between the two Java grids and the Bedrock emitter definitions.
export const PARTICLES = 'textures/particle/';
export const PARTICLE_SHEET = PARTICLES + 'particles';
export const fishingHook = (format: number) => 'textures/entity/' + (format >= 84 ? 'fishing/' : '') + 'fishing_hook';

export type Cell = { name: string; x: number; y: number; w: number; h: number };

// These Bedrock effects have matching roles in Java. Their programs, tint,
// frame timing and the other effects reusing a cell do not follow the pixels.
const emitters: Record<string, string[]> = {
  bubble: ['basic_bubble'], flame: ['basic_flame'], heart: ['heart'],
  angry: ['villager_angry'], glint: ['villager_happy'], note: ['note'],
  drip_fall: ['water_drip', 'lava_drip'], generic_0: ['mycelium_dust'],
  splash: ['rain_splash'],
};

type Emitter = {
  description?: { identifier?: string; basic_render_parameters?: { texture?: string; material?: string } };
  components?: { 'minecraft:particle_appearance_billboard'?: {
    uv?: { texture_width?: number; texture_height?: number; uv_size?: unknown[]; uv?: unknown[]; flipbook?: unknown };
  } };
};

// Some packs include vanilla particle definitions under different filenames.
// Match both the identifier and the binding, not the file's basename alone.
export function emitterOverrides(input: Map<string, Uint8Array>) {
  const overrides = new Map<string, string>();
  for (const [path, bytes] of input) {
    if (!path.startsWith('particles/') || !path.endsWith('.json')) continue;
    let effect: Emitter | undefined;
    try { effect = (parseJsonc(strFromU8(bytes)) as { particle_effect?: Emitter })?.particle_effect; }
    catch { /* A broken override cannot confirm the default location. */ }
    const id = effect?.description?.identifier;
    if (typeof id === 'string' && !id.startsWith('minecraft:')) continue;
    const key = typeof id === 'string' ? id.slice(10).replace(/_particle$/, '') : path.slice(10, -5);
    const mat = effect?.description?.basic_render_parameters;
    const box = effect?.components?.['minecraft:particle_appearance_billboard']?.uv;
    const valid = !overrides.has(key) && mat?.texture === PARTICLE_SHEET && mat.material === 'particles_alpha' &&
      box?.texture_width === 128 && box.texture_height === 128 && JSON.stringify(box.uv_size) === '[8,8]' && !box.flipbook;
    overrides.set(key, valid ? JSON.stringify(box.uv) ?? '' : '');
  }
  return overrides;
}

export function particleCells(hookFormat: number, extended: boolean, overrides?: Map<string, string>): Cell[] {
  const result: Cell[] = [];
  const put = (name: string, x: number, y: number, size = 8) => {
    if (overrides) {
      const splash = name.startsWith('splash_');
      const keys = emitters[splash ? 'splash' : name];
      const uv = JSON.stringify([splash ? '24+Math.Round(variable.particle_random_1*3.0)*8' : x, y]);
      if (!keys || keys.some(key => overrides.has(key) && overrides.get(key) !== uv)) return;
    }
    result.push({ name: PARTICLES + name, x, y, w: size, h: size });
  };
  for (const [row, prefix] of [[0, 'generic'], [8, 'effect'], [9, 'spell'], [10, 'spark'], [11, 'glitter']] as const) {
    for (let i = 0; i < 8; i++) put(prefix + '_' + i, i * 8, row * 8);
  }
  for (let i = 0; i < 4; i++) put('splash_' + i, 24 + i * 8, 8);
  for (let i = 0; i < 26; i++) put('sga_' + String.fromCharCode(97 + i), (i + 1) % 16 * 8, i < 15 ? 112 : 120);
  for (const [row, names] of [
    [2, ['bubble']], [3, ['flame', 'lava']], [4, ['note', 'critical_hit', 'enchanted_hit', 'damage']],
    [5, ['heart', 'angry', 'glint']], [7, ['drip_hang', 'drip_fall', 'drip_land']],
  ] as const) names.forEach((name, col) => put(name, col * 8, row * 8));
  put('flash', 32, 16, 32);
  if (extended) {
    put('nautilus', 0, 104);
    for (let i = 0; i < 5; i++) put('bubble_pop_' + i, i * 16, 131, 16);
  }
  if (!overrides) result.push({ name: fishingHook(hookFormat), x: 8, y: 16, w: 8, h: 8 });
  return result;
}
