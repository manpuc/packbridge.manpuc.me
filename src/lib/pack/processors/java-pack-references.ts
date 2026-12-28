import { strFromU8, strToU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { decodeImageToRgbaSync, decodePngToRgbaSync, getPngDimensions } from './image';
import { downgradeLegacyPath, normalizeLegacyPath } from '../legacy';
import { getActiveMappings, getFallbackMappings } from '../rules';
import type { JavaVersion } from '../versions';
import { predatesJavaRole, unavailableSprite } from './texture-versions';

type RecordJson = Record<string, any>;
type Change = {
  skip?: string;
  target?: string;
  mergedInto?: string;
  bytes?: Uint8Array;
  warning?: string;
  extraDefinition?: { path: string; bytes: Uint8Array };
};
const object = (v: unknown): v is RecordJson => !!v && typeof v === 'object' && !Array.isArray(v);
const encode = (o: unknown) => strToU8(JSON.stringify(o, null, 2));
const plain = (id: string) => id.replace(/^minecraft:/, '');
const resource = /^(?:([a-z0-9_.-]+):)?([-a-z0-9_./]+)$/;
const prefix = 'assets/minecraft/textures/';

// Follow resource identifiers, never arbitrary strings elsewhere in a
// model. A directory source preserves the sprite's namespace.
function spriteBindings() {
  const singles = new Map<string, string>();
  const directories: { prefix: string; source: string }[] = [];
  let uncertain = false;
  return {
    add(entry: RecordJson) {
      if (typeof entry.type !== 'string') { uncertain = true; return; }
      if (plain(entry.type) === 'single' && typeof entry.resource === 'string' &&
          (entry.sprite === undefined || typeof entry.sprite === 'string')) {
        const id = plain(entry.sprite ?? entry.resource);
        if (singles.has(id) && singles.get(id) !== entry.resource) uncertain = true;
        singles.set(id, entry.resource);
      } else if (plain(entry.type) === 'directory' && typeof entry.source === 'string' &&
          typeof entry.prefix === 'string' && entry.prefix) {
        directories.unshift({ prefix: entry.prefix, source: entry.source });
      } else uncertain = true;
    },
    hasUniqueSource(id: string) {
      const name = plain(id);
      return !uncertain && Number(singles.has(name)) +
        directories.filter(d => name.startsWith(d.prefix)).length === 1;
    },
    resolve(id: string) {
      const direct = singles.get(plain(id));
      if (direct) return direct;
      const m = resource.exec(id);
      if (!m) return id;
      const rule = directories.find(d => m[2].startsWith(d.prefix));
      if (!rule) return id;
      return (m[1] ? m[1] + ':' : '') + rule.source + '/' + m[2].slice(rule.prefix.length);
    },
  };
}

// Model IDs are not texture stems. In 1.12 "grass" is a block, "tall_grass"
// a one-high plant and "double_grass" a two-high plant. Translate in one hop.
const beforeOak = (format: number, id?: string) => format < 4 || id === '1.13.0';
const smoothSlab = (format: number, id?: string) => beforeOak(format, id) ? 'stone_slab' : 'smooth_stone_slab';

function modelNames(from: number, to: number, fromId: string | undefined, toId: string) {
  const names = new Map<string, string>();
  const bind = (kinds: string[], name: (format: number, id?: string) => string) => {
    const src = name(from, fromId), dest = name(to, toId);
    if (src === dest) return;
    for (const kind of kinds) names.set(kind + '/' + src, kind + '/' + dest);
  };
  const all = ['block', 'item', 'state'];
  bind(['state', 'item'], f => f < 4 ? 'grass' : 'grass_block');
  bind(['block'], f => f < 4 ? 'grass_normal' : 'grass_block');
  bind(['block'], f => f < 4 ? 'grass_snowed' : 'grass_block_snow');
  bind(all, f => f < 4 ? 'tall_grass' : f < 22 ? 'grass' : 'short_grass');
  for (const [old, current] of [
    ['double_grass', 'tall_grass'], ['double_fern', 'large_fern'], ['double_rose', 'rose_bush'],
    ['paeonia', 'peony'], ['syringa', 'lilac'], ['sunflower', 'sunflower'],
  ]) {
    bind(['state', 'item'], f => f < 4 ? old : current);
    for (const half of ['bottom', 'top']) {
      const stem = old.startsWith('double_') ? old : 'double_' + old;
      bind(['block'], f => (f < 4 ? stem : current) + '_' + half);
    }
  }
  bind(all, f => f < 4 ? 'houstonia' : 'azure_bluet');
  bind(all, f => f < 4 ? 'reeds' : 'sugar_cane');
  bind(['block'], f => f < 4 ? 'orchid' : 'blue_orchid');
  bind(['block'], f => f < 4 ? 'daisy' : 'oxeye_daisy');
  // Both 1.13 and 1.14 declare format 4. In particular, the 1.14 plain
  // stone slab is a different block, not a new name for the old slab.
  if (from !== 4 || fromId) {
    bind(all, (f, id) => beforeOak(f, id) ? 'sign' : 'oak_sign');
    bind(['state'], (f, id) => beforeOak(f, id) ? 'wall_sign' : 'oak_wall_sign');
    for (const [color, dye] of [['red', 'rose_red'], ['green', 'cactus_green'], ['yellow', 'dandelion_yellow']]) {
      bind(['item'], (f, id) => f < 4 ? 'dye_' + color : id === '1.13.0' ? dye : color + '_dye');
    }
    bind(['state', 'item'], smoothSlab);
    for (const [old, suffix] of [['half_slab_stone', ''], ['upper_slab_stone', '_top'], ['double_stone', '_double']]) {
      bind(['block'], (f, id) => f < 4 ? old : smoothSlab(f, id) + suffix);
    }
  }
  bind(['block'], f => f < 4 ? 'half_slab' : 'slab');
  bind(['block'], f => f < 4 ? 'upper_slab' : 'slab_top');
  bind(['block'], f => f < 4 ? 'double_stone_top' : 'smooth_stone');
  bind(all, f => f < 7 ? 'grass_path' : 'dirt_path');
  bind(all, f => f < 69 ? 'chain' : 'iron_chain');
  if (from >= 42 && to >= 42) {
    for (const suffix of ['', '_horizontal']) bind(['block'], f => 'creaking_heart_' + (f < 55 ? 'active' : 'awake') + suffix);
  }
  bind(['item'], f => f < 32 ? 'scute' : 'turtle_scute');
  bind(['item'], f => f < 4 ? 'clownfish' : 'tropical_fish');
  for (const motif of ['archer', 'arms_up', 'prize', 'skull']) {
    bind(['item'], f => f < 15 ? 'pottery_shard_' + motif : motif + '_pottery_sherd');
  }
  return names;
}

// 1.21.2 had three states (two models), 1.21.4 a boolean, then 1.21.5
// introduced a separate dormant model. Preserve the supplied axes/rotations.
function heartVariants(variants: RecordJson, from: number, to: number, paths: Set<string>, change: Change) {
  const keys = (format: number, axis: string) => format < 46
    ? ['active', 'disabled', 'dormant'].map(v => axis + ',creaking=' + v)
    : format < 55 ? ['active=true,' + axis, 'active=false,' + axis]
    : ['awake', 'uprooted', 'dormant'].map(v => axis + ',creaking_heart_state=' + v);
  for (const axis of ['axis=x', 'axis=y', 'axis=z']) {
    const old = keys(from, axis), next = keys(to, axis);
    const suffix = axis === 'axis=y' ? '' : '_horizontal';
    const active = variants[old[0]];
    for (const [i, key] of old.entries()) {
      if (!Object.hasOwn(variants, key) || key === next[i]) continue;
      if (next[i]) {
        if (Object.hasOwn(variants, next[i])) throw new Error();
        const entry = variants[key];
        if (i === 2 && to < 46 && typeof entry?.model === 'string' &&
            plain(entry.model) === 'block/creaking_heart_dormant' + suffix &&
            !paths.has('assets/minecraft/models/' + plain(entry.model) + '.json')) {
          entry.model = 'minecraft:block/creaking_heart_active' + suffix;
          change.warning = 'Using the shared 1.21.2 model for the dormant state';
        }
        variants[next[i]] = entry;
      } else change.warning = 'The target only has active and inactive states. Dormant state omitted';
      delete variants[key];
    }
    if (old.length === 2 && next.length === 3 && active && !variants[next[2]]) {
      change.warning = 'Source has no dormant state. Check target dormant model';
      if (typeof active.model === 'string' && plain(active.model) === 'block/creaking_heart_active' + suffix) {
        variants[next[2]] = { ...active, model: 'minecraft:block/creaking_heart_' + (to < 46 ? 'active' : 'dormant') + suffix };
      }
    }
  }
  if (Object.keys(variants).length === 0) change.skip = 'No matching heart states on target';
}

export function planJavaPackReferences(
  files: Iterable<[string, Uint8Array]>,
  from: number,
  to: JavaVersion,
  texturePath: (path: string) => string,
  fromId?: string,
) {
  const target = to.packFormat;
  const names = modelNames(from, target, fromId, to.id);
  const paths = new Set<string>();
  const changes = new Map<string, Change>();
  const referenced = new Set<string>();
  const conditional = new Map<string, Set<string>>();
  let links = referenced;
  const sprites = spriteBindings();
  const combined = new Map<string, RecordJson>();
  const entries: [string, string, string, string, Uint8Array][] = [];
  for (const [path, bytes] of files) {
    paths.add(path);
    const m = /^assets\/([a-z0-9_.-]+)\/(models\/(?:item|block)|items|blockstates|atlases)\/([a-z0-9_./-]+)\.json$/.exec(path);
    if (!m || (m[2] === 'atlases' && !['blocks', 'items'].includes(m[3]))) continue;
    entries.push([path, m[1], m[2], m[3], bytes]);
  }
  if (from < 4 && target >= 4) {
    // The legacy parent is a cube template. In 1.13 its ID selects a plant.
    const base = 'assets/minecraft/models/';
    if (paths.has(base + 'block/grass.json')) {
      let template = 'block/legacy_grass';
      while (paths.has(base + template + '.json')) template += '_';
      names.set('block/grass', template);
    } else {
      names.set('block/grass', 'block/grass_block');
      // A standalone child must inherit the target cube, not itself.
      if (paths.has(base + 'block/grass_normal.json')) names.delete('block/grass_normal');
    }
  }
  const move = (id: string) => names.get(id) ?? id;
  const model = (id: string) => {
    if (!plain(id).includes(':')) links.add('assets/minecraft/models/' + plain(id) + '.json');
    return (id.startsWith('minecraft:') ? 'minecraft:' : '') + move(plain(id));
  };
  const stateModel = (id: string) => {
    const m = resource.exec(id);
    if (!m) return id;
    const relative = from < 4 ? 'block/' + m[2] : m[2];
    const next = m[1] && m[1] !== 'minecraft' ? relative : model(relative);
    return (m[1] ? m[1] + ':' : '') + (target < 4 ? next.replace(/^block\//, '') : next);
  };
  function texture(id: string, sprite = true): string {
    if (id.startsWith('#')) return id;
    if (target < 12 && sprite) id = sprites.resolve(id);
    const rel = plain(id);
    if (rel.startsWith('entity/')) links.add(prefix + rel + '.png');
    if (!/^(?:items?|blocks?)\/[a-z0-9_./-]+$/.test(rel)) return id;
    const src = prefix + rel + '.png';
    const dest = texturePath(src);
    links.add(src);
    return (id.startsWith('minecraft:') ? 'minecraft:' : '') + dest.slice(prefix.length, -4);
  }
  // Atlas files come first in the sorted pack. Read single-sprite bindings
  // before any model, including those in other namespaces.
  entries.sort((a, b) => Number(b[2] === 'atlases') - Number(a[2] === 'atlases'));
  for (const [path, ns, folder, name, bytes] of entries) {
    const change: Change = {};
    const kind = folder === 'blockstates' ? 'state' : folder === 'models/block' ? 'block' : 'item';
    const renamed = ns === 'minecraft' && folder !== 'atlases' ? move(kind + '/' + name).slice(kind.length + 1) : name;
    const base = 'assets/' + ns + '/';
    links = referenced;
    const category = (kind === 'state' ? 'block' : kind) + '/';
    if (ns === 'minecraft' && folder !== 'atlases' && predatesJavaRole(category + name, fromId, to.id, category + renamed)) {
      if (folder === 'items' || folder === 'blockstates') {
        changes.set(path, { skip: 'This Java version predates the vanilla item or block ID' });
        continue;
      }
      // An unused newer model must not make its own sprite look reachable.
      // Another, supported model may still inherit it in a custom pack.
      links = new Set();
      conditional.set(path, links);
      change.warning = 'Model kept as a dependency only. Target has no corresponding vanilla ID';
    }
    if (ns === 'minecraft' && folder !== 'atlases' && (from !== 4 || fromId) &&
        !beforeOak(from, fromId) && beforeOak(target, to.id) && /^stone_slab(_top)?$/.test(name)) {
      changes.set(path, { skip: 'Plain stone slab has no equivalent here. The legacy slot belongs to smooth stone' });
      continue;
    }
    if (renamed !== name) change.target = base + folder + '/' + renamed + '.json';
    try {
      const doc = parseJsonc(strFromU8(bytes));
      if (!object(doc)) throw new Error();
      const original = JSON.stringify(doc);
      if (ns === 'minecraft' && from === 4 && !fromId && /^(?:(?:oak_)?(?:wall_)?sign|(?:smooth_)?stone_slab.*|.*_dye|rose_red|cactus_green|dandelion_yellow)$/.test(name)) {
        change.warning = 'Java format 4 alone does not distinguish 1.13 and 1.14. Check the model ID';
      }
      if (folder === 'atlases') {
        if (!Array.isArray(doc.sources)) throw new Error();
        const blockAtlas = base + 'atlases/blocks.json', itemAtlas = base + 'atlases/items.json';
        const itemSources: RecordJson[] = [];
        for (const source of doc.sources) {
          if (!object(source) || typeof source.type !== 'string') throw new Error();
          if (target < 12 && from >= 12 && ns === 'minecraft' && (name === 'blocks' || from >= 75)) sprites.add(source);
          if (plain(source.type) === 'single' && typeof source.resource === 'string') {
            source.resource = texture(source.resource, false);
            if (typeof source.sprite === 'string' && target >= 12) source.sprite = texture(source.sprite, false);
            if (plain(source.sprite ?? source.resource).startsWith('item/')) itemSources.push(source);
          } else if (plain(source.type) === 'directory' && typeof source.prefix === 'string' && typeof source.source === 'string') {
            if (source.prefix.startsWith('item/')) itemSources.push(source);
          } else if ((from >= 75) !== (target >= 75)) change.warning = 'Custom atlas rules kept. Check filters and permutations across the 1.21.11 atlas split';
        }
        if (target < 12) change.warning = 'Target predates Java atlas definitions. Only direct sprite references can be inlined';
        else if (from < 75 && target >= 75 && path === blockAtlas && itemSources.length) {
          if (paths.has(itemAtlas) || change.warning) change.warning = 'Cannot split custom item sources safely. Kept both atlas definitions';
          else if (itemSources.length === doc.sources.length) change.target = itemAtlas;
          else {
            doc.sources = doc.sources.filter((s: RecordJson) => !itemSources.includes(s));
            change.extraDefinition = { path: itemAtlas, bytes: encode({ sources: itemSources }) };
          }
        } else if (from >= 75 && target < 75 && !change.warning) {
          if (path === blockAtlas) combined.set(path, doc);
          else if (!paths.has(blockAtlas)) change.target = blockAtlas;
          else {
            const existing = combined.get(blockAtlas);
            if (existing && Object.keys(doc).length === 1) {
              changes.set(blockAtlas, { bytes: encode({ ...existing, sources: [...existing.sources, ...doc.sources] }) });
              change.mergedInto = blockAtlas;
            } else change.warning = 'Unable to merge custom atlas rules. Kept both definitions';
          }
        }
      } else if (folder === 'blockstates') {
        const update = (v: unknown) => {
          for (const opt of Array.isArray(v) ? v : [v]) {
            if (object(opt) && typeof opt.model === 'string') opt.model = stateModel(opt.model);
          }
        };
        if (object(doc.variants)) {
          if (ns === 'minecraft' && name === 'creaking_heart' && from >= 42 && target >= 42 && Math.min(from, target) < 55) {
            heartVariants(doc.variants, from, target, paths, change);
          }
          if (ns === 'minecraft' && (from !== 4 || fromId) && name === smoothSlab(from, fromId) &&
              (from < 4) !== (target < 4)) {
            const variants = doc.variants;
            const src = from < 4 ? 'half=' : 'type=', dst = target < 4 ? 'half=' : 'type=';
            for (const side of ['bottom', 'top']) {
              if (!Object.hasOwn(variants, src + side)) continue;
              if (Object.hasOwn(variants, dst + side)) throw new Error();
              variants[dst + side] = variants[src + side];
              delete variants[src + side];
            }
            if (from < 4 && !variants['type=double']) {
              variants['type=double'] = { model: 'double_stone' };
            } else if (target < 4 && variants['type=double']) {
              const double = base + 'blockstates/stone_double_slab.json';
              if (paths.has(double)) throw new Error();
              const normal = variants['type=double'];
              update(normal);
              change.extraDefinition = { path: double, bytes: encode({ variants: { normal, all: { model: 'double_stone_top' } } }) };
              delete variants['type=double'];
            }
          }
          if (ns === 'minecraft' && from < 4 && target >= 4 && name === 'stone_double_slab') {
            change.warning = 'Custom double slab states need a manual merge with the smooth slab blockstate';
          }
          const old = from < 4 ? 'normal' : '', next = target < 4 ? 'normal' : '';
          if (old !== next && old in doc.variants) {
            if (next in doc.variants) throw new Error();
            doc.variants[next] = doc.variants[old];
            delete doc.variants[old];
          }
          for (const option of Object.values(doc.variants)) update(option);
        }
        if (Array.isArray(doc.multipart)) {
          for (const part of doc.multipart) if (object(part)) update(part.apply);
          if (target === 1) change.warning = 'Java 1.8 has no multipart blockstates. Conditions kept for manual conversion';
        }
      } else if (folder === 'items') {
        const node = doc.model;
        if (target < 46) {
          const output = base + 'models/item/' + renamed + '.json';
          if (!object(node) || !['model', 'minecraft:model'].includes(node.type) || typeof node.model !== 'string' ||
              Object.keys(node).some(k => k !== 'model' && k !== 'type') || Object.keys(doc).length !== 1) {
            change.target = path;
            change.warning = 'Item selection or tint cannot be represented by one legacy model. Kept the source definition';
          } else if (paths.has(base + 'models/item/' + name + '.json') || paths.has(output)) {
            if (plain(node.model) !== (ns === 'minecraft' ? '' : ns + ':') + 'item/' + name) {
              change.warning = 'Selected item model conflicts with a supplied legacy model. Kept both files';
            }
          } else if (plain(node.model) !== (ns === 'minecraft' ? '' : ns + ':') + 'item/' + name) {
            change.target = output;
            change.bytes = encode({ parent: model(node.model) });
          } else change.warning = 'Definition refers to a default item model. Legacy targets ignore item definitions';
        } else {
          // Only model nodes name a model. Case labels, property IDs and tints
          // can contain similar-looking strings and must stay untouched.
          const pending = [node];
          while (pending.length) {
            const part = pending.pop();
            if (!object(part)) continue;
            if (typeof part.model === 'string' && ['model', 'minecraft:model'].includes(part.type)) part.model = model(part.model);
            for (const child of Object.values(part)) {
              if (Array.isArray(child)) { for (const v of child) if (object(v)) pending.push(v); }
              else if (object(child)) pending.push(child);
            }
          }
        }
      } else {
        if (typeof doc.parent === 'string') {
          if (from >= 69 && target < 69 && plain(doc.parent) === 'block/template_chain' &&
              !paths.has('assets/minecraft/models/block/template_chain.json')) {
            // Older packs have geometry on block/chain itself. Writing a
            // child of a nonexistent template would shadow the working model.
            if (ns === 'minecraft' && folder === 'models/block' && name === 'iron_chain' &&
                Object.keys(doc).length === 2 && object(doc.textures) && Object.keys(doc.textures).length === 1 &&
                typeof doc.textures.texture === 'string' && plain(doc.textures.texture) === 'block/iron_chain') {
              changes.set(path, { skip: 'Kept the target chain geometry. Its texture is provided directly' });
              continue;
            }
            change.warning = 'Missing block/template_chain on the target. Custom geometry requires a supplied parent';
            change.target = path;
          }
          doc.parent = model(doc.parent);
          if (from < 4 && target >= 4 && name === 'grass_normal' && plain(doc.parent) === 'block/grass_block' &&
              !paths.has(base + 'blockstates/grass.json')) {
            change.warning = 'Grass cube kept as a child of the standard target cube. A blockstate binding is required';
          }
          if (target === 1 && /^(?:minecraft:)?item\/(?:handheld|generated)$/.test(doc.parent)) doc.parent = 'builtin/generated';
          if (from === 1 && target > 1 && doc.parent === 'builtin/generated') {
            doc.parent = ns === 'minecraft' && name === 'diamond_sword' ? 'item/handheld' : 'item/generated';
          }
        }
        if (object(doc.textures)) {
          const atlases = new Set<string>();
          for (const key of Object.keys(doc.textures)) {
            if (typeof doc.textures[key] !== 'string') continue;
            const next = texture(doc.textures[key]);
            doc.textures[key] = next;
            const folder = next.split(':').pop()?.split('/')[0];
            if (folder === 'item' || folder === 'block') atlases.add(folder);
          }
          if (target >= 75 && (atlases.size > 1 || (kind === 'block' && atlases.has('item')))) {
            change.warning = 'Java 1.21.11+ requires a single atlas per model. Check mixed block and item textures';
          }
        }
        if (Array.isArray(doc.elements)) {
          for (const part of doc.elements) if (object(part?.faces)) {
            for (const face of Object.values(part.faces)) if (object(face) && typeof face.texture === 'string') face.texture = texture(face.texture);
          }
        }
        if (Array.isArray(doc.overrides)) {
          for (const override of doc.overrides) if (typeof override?.model === 'string') override.model = model(override.model);
          if (from < 46 && target >= 46) change.warning = 'Legacy item predicates kept. Target needs an explicit item selector';
        }
        if (folder === 'models/item' && from < 46 && target >= 46 && !doc.overrides &&
            ns === 'minecraft' && /^(?:stone|(?:oak|birch|spruce|jungle|acacia|dark_oak)_planks)$/.test(name)) {
          // Vanilla now points directly at the block. Retain an explicit
          // inventory override without changing the placed model.
          const dest = base + 'items/' + renamed + '.json';
          if (!paths.has(dest)) change.extraDefinition = { path: dest, bytes: encode({ model: {
            type: 'minecraft:model', model: 'minecraft:item/' + renamed,
          } }) };
        }
      }
      if (!change.bytes && JSON.stringify(doc) !== original) change.bytes = encode(doc);
      if (ns === 'minecraft' && unavailableSprite(prefix + (kind === 'item' ? 'item/' : 'block/') + renamed + '.png', to.id)) {
        change.warning ??= 'No verified matching vanilla role in this Java version. Custom model kept';
      }
    } catch {
      change.warning = 'Invalid or conflicting Java reference data. Kept the original file';
      change.target = path;
    }
    if (change.target || change.bytes || change.warning || change.extraDefinition || change.mergedInto) changes.set(path, change);
  }
  // Set iteration also visits newly reached dependencies, once per path.
  for (const path of referenced) {
    const children = conditional.get(path);
    if (children) for (const child of children) referenced.add(child);
  }
  for (const path of conditional.keys()) {
    if (!referenced.has(path)) changes.set(path, { skip: 'No target item or block references this newer Java model' });
  }
  return { changes, referenced };
}

// A flat color override is independent of optional 3D geometry export. Only
// follow vanilla roles with one unambiguous rendered layer and a supplied PNG.
export function planJavaSpriteAliases(files: Iterable<[string, Uint8Array]>, format: number) {
  const docs = new Map<string, Uint8Array>();
  const images = new Set<string>();
  const roles = new Map<string, string>();
  const warnings = new Map<string, string>();
  const aliases = new Map<string, string>();
  const hidden = new Set<string>();
  const old = format < 4;
  const blocks = spriteBindings(), items = format >= 75 ? spriteBindings() : blocks;
  for (const [path, bytes] of files) {
    if (/^assets\/[^/]+\/textures\/.+\.png$/.test(path)) images.add(path);
    if (format >= 12 && (path === 'assets/minecraft/atlases/blocks.json' ||
        (format >= 75 && path === 'assets/minecraft/atlases/items.json'))) {
      const sprites = path.endsWith('items.json') ? items : blocks;
      try {
        const atlas = parseJsonc(strFromU8(bytes));
        if (!object(atlas) || !Array.isArray(atlas.sources)) throw new Error();
        for (const entry of atlas.sources) if (object(entry)) sprites.add(entry);
      } catch {
        warnings.set(path, 'Invalid Java sprite source. No atlas aliases resolved');
      }
    }
    if (!/^assets\/[^/]+\/(?:models|items|blockstates)\/.+\.json$/.test(path)) continue;
    docs.set(path, bytes);
    const match = /^assets\/minecraft\/(models\/(?:item|block)|items|blockstates)\/([a-z_]+)\.json$/.exec(path);
    if (!match) continue;
    const [, folder, id] = match;
    const item = folder.endsWith('item') || folder === 'items';
    if ((folder === 'items' && format < 46) || (item
      ? !/^(?:wooden|stone|iron|golden|diamond|netherite|copper)_(?:axe|sword|pickaxe|shovel|hoe)$/.test(id)
      : !/^(?:stone|granite|polished_granite|diorite|polished_diorite|andesite|polished_andesite|(?:oak|spruce|birch|jungle|acacia|dark_oak)_planks)$/.test(id))) continue;
    const role = (item ? 'item/' : 'block/') + id;
    if (!roles.has(role) || folder === 'items' || folder === 'blockstates') roles.set(role, path);
  }

  const read = (path: string) => {
    const bytes = docs.get(path);
    if (!bytes) return;
    try { return parseJsonc(strFromU8(bytes)) as RecordJson; } catch { return; }
  };
  function resolve(role: string, path: string): string | undefined {
    const item = role.startsWith('item/');
    let id = role;
    if (path.startsWith('assets/minecraft/items/')) {
      const node = read(path)?.model;
      if (!node || !['model', 'minecraft:model'].includes(node.type) || node.tints || typeof node.model !== 'string') return;
      id = plain(node.model);
    } else if (path.startsWith('assets/minecraft/blockstates/')) {
      const states = read(path)?.variants;
      const variant = states?.[old ? 'normal' : ''];
      if (!object(variant) || typeof variant.model !== 'string' || variant.x || variant.y || Object.keys(states).length !== 1) return;
      id = (old ? 'block/' : '') + plain(variant.model);
    }
    const textures = new Map<string, string>();
    const visited = new Set<string>();
    while (item ? !['builtin/generated', 'item/generated', 'item/handheld'].includes(id) : id !== 'block/cube_all') {
      if (visited.has(id) || visited.size >= 32) return;
      visited.add(id);
      const m = resource.exec(id);
      if (!m) return;
      const model = read('assets/' + (m[1] ?? 'minecraft') + '/models/' + m[2] + '.json');
      if (!model || model.elements || model.overrides || typeof model.parent !== 'string') return;
      if (object(model.textures)) for (const [key, ref] of Object.entries(model.textures)) {
        if (item && /^layer[1-9]/.test(key)) return;
        if (typeof ref === 'string' && !textures.has(key)) textures.set(key, ref);
      }
      id = plain(model.parent);
    }
    let ref = textures.get(item ? 'layer0' : 'all');
    for (let n = 0; ref?.startsWith('#') && n < textures.size; n++) ref = textures.get(ref.slice(1));
    if (!ref || !/^(?:[a-z0-9_.-]+:)?(?:items?|blocks?)\//.test(ref)) return;
    const sprites = item ? items : blocks;
    const m = resource.exec(sprites.resolve(ref));
    if (!m || /^(?:entity|font|gui|models|environment|painting|particle)\//.test(m[2])) return;
    // Since 1.19.3 a model alone cannot load an icon in the obsolete plural folder.
    if (format >= 12 && (!m[1] || m[1] === 'minecraft') && m[2] === 'items/trident' && !sprites.hasUniqueSource(ref)) return;
    return 'assets/' + (m[1] ?? 'minecraft') + '/textures/' + m[2] + '.png';
  }

  const claims = new Map<string, string[]>();
  for (const [role, path] of roles) {
    const file = resolve(role, path);
    if (file && images.has(file)) {
      const list = claims.get(file) ?? [];
      list.push(role);
      claims.set(file, list);
    } else if (!file || file !== prefix + role + '.png') {
      warnings.set(path, 'Missing or non-static Java model binding. No texture reassigned');
    }
  }
  for (const [file, list] of claims) {
    const dest = prefix + list[0] + '.png';
    const source = old ? downgradeLegacyPath(dest, format) : dest;
    if (file === source && list.length === 1) continue;
    const normalized = normalizeLegacyPath(file, format);
    // A fallback spelling is not a second, vanilla consumer of this custom sprite.
    const customTrident = format >= 4 && file === prefix + 'items/trident.png';
    if (list.length > 1 || !customTrident && (Object.hasOwn(getActiveMappings().java_to_bedrock, file) ||
        Object.hasOwn(getFallbackMappings().java_to_bedrock, normalized.replace(/^assets\/minecraft\//, 'assets/')))) {
      for (const id of list) warnings.set(roles.get(id)!, 'Shared Java texture. The original material is preserved');
      continue;
    }
    aliases.set(file, dest);
    hidden.add(source);
    hidden.add(dest);
  }
  return { aliases, hidden, warnings };
}
function validCommandStrip({height, width}: {height: number; width: number}, meta?: Uint8Array) {
  const count = height / width;
  if (!meta || !Number.isInteger(count)) return false;
  let data: unknown;
  try { data = parseJsonc(strFromU8(meta)); } catch { return false; }
  if (count === 1 && object(data) && !('animation' in data)) return true;
  if (!object(data) || !object(data.animation)) return false;
  const { frames, frametime } = data.animation;
  const validTime = (n: number = 1) => Number.isInteger(n) && n > 0;
  const validFrame = (f: unknown) => {
    const index = object(f) ? f.index : f;
    return Number.isInteger(index) && index >= 0 && index < count && (!object(f) || validTime(f.time));
  };
  return (data.animation.width ?? width) === width && (data.animation.height ?? width) === width &&
    validTime(frametime) && (frames === undefined || Array.isArray(frames) && frames.every(validFrame));
}


/** Java 1.8 uses one cube_all image, including the item. From 1.9 the
 * regular command block has four sprite roles. Split before PBR/animation
 * processing, retaining the physical names for the report and progress. */
export function expandCommandBlock(
  files: Record<string, Uint8Array>, root: string, bedrock: boolean, verified: boolean,
  pbr: boolean, keepSource: boolean,
) {
  const mc = root + 'assets/minecraft/';
  const base = mc + 'textures/blocks/command_block';
  const suffixes = ['.png', '.png.mcmeta', '_n.png', '_s.png', '_n.png.mcmeta', '_s.png.mcmeta'];
  if (!suffixes.some(s => files[base + s])) return;

  const custom = ['blockstates/command_block', 'models/block/command_block', 'models/item/command_block',
    'models/block/cube_all', 'models/block/cube'].some(s => files[mc + s + '.json']);
  if (custom && !bedrock) return;
  const variants = ['front', 'back', 'side', 'conditional'].map(name => [
    base + '_' + name, mc + 'textures/block/command_block_' + name,
  ]);
  const roles = variants.filter(pair => !pair.some(stem => files[stem + '.png'])).map(([stem]) => stem);
  const image = files[base + '.png'];
  const color = image && decodePngToRgbaSync(image);
  let blocked = custom ? 'Custom Java command block model. Cannot infer individual Bedrock faces'
    : !verified ? 'No verified command block face layout for this target version'
    : !color ? 'Missing or unreadable Java 1.8 command block image'
    : !roles.length ? 'Every command block face has an explicit replacement' : undefined;
  if (color && !blocked && color.height !== color.width && !validCommandStrip(color, files[base + '.png.mcmeta'])) {
    blocked = 'Command block strip requires a matching square-frame animation with valid frame indices';
  }

  const held: [string, Uint8Array, string][] = [];
  if (!blocked) {
    // The legacy and flattened folders converge at the target. Never
    // let an unrelated sidecar attach just because their stems coincide.
    for (const stem of variants.flat()) {
      if (files[stem + '.png']) continue;
      for (const suffix of suffixes.slice(1)) {
        const path = stem + suffix;
        if (!files[path] || (bedrock && !pbr && suffix.startsWith('_'))) continue;
        held.push([path, files[path], 'No matching command block face color in this folder. Kept the selected image and its material together']);
        delete files[path];
      }
    }
  }

  const originals = new Map<string, string>();
  const extra = new Set<string>();
  for (const suffix of suffixes) {
    const path = base + suffix;
    const material = suffix.startsWith('_');
    if (bedrock && !pbr && material) continue;
    const map = material && files[base + suffix.replace(/\.mcmeta$/, '')];
    const dims = map && getPngDimensions(map);
    const reason = blocked || (material && (!dims || color?.width !== dims.width || color.height !== dims.height)
      ? 'Command block material and color must have identical frame dimensions' : undefined);
    if (reason) {
      if (files[path] && !keepSource) held.push([path, files[path], reason]);
    } else for (const [i, stem] of roles.entries()) {
      const dest = stem + suffix;
      if (!files[path]) continue;
      files[dest] = files[path];
      originals.set(dest, path);
      if (i > 0 || keepSource) extra.add(dest);
    }
    if (!keepSource) delete files[path];
  }
  return { originals, extra, held };
}

// Java 1.8 exposes only the "normal" state. Its item inherits the block
// model. Keep the later unconditional, north-facing pose, never a
// conditional side, repeating face or chain face.
const model18 = 'assets/minecraft/models/block/command_block.json';
const single18 = 'blocks/command_block';

export function unsupportedCommandState(path: string) {
  return /^assets\/minecraft\/textures\/blocks\/(?:(?:chain|repeating)_command_block_(?:front|back|side|conditional)|command_block_conditional)(?:_[ns])?\.png(?:\.mcmeta)?$/.test(path);
}

export function validCommandFace(input: Uint8Array) {
  const image = decodeImageToRgbaSync(input);
  return !!image && !(image.height % image.width);
}

export function planLegacyCommandModel(
  active: Iterable<[string, Uint8Array]>, packFormat: number | undefined,
  bindings?: ReadonlyMap<string, { canonical: string; face?: boolean; peers?: { canonical: string }[] }>,
) {
  const mc = 'assets/minecraft/';
  const files = new Map<string, Uint8Array>();
  for (const [key, bytes] of active) {
    const path = bindings ? key.toLowerCase() : key;
    if (path.includes('command_block') || path.endsWith('/cube.json') || path.endsWith('/cube_directional.json') ||
        path.endsWith('/atlases/blocks.json') || bindings?.has(path.replace(/\.tga$/, '.png'))) files.set(path, bytes);
  }
  if (files.get(model18) || files.get(mc + 'textures/blocks/command_block.png') || files.get(mc + 'textures/block/command_block.png') ||
      files.get('textures/blocks/command_block.png') || files.get('textures/blocks/command_block.tga') ||
      ['blockstates/command_block', 'models/item/command_block', 'items/command_block', 'models/block/cube',
        'models/block/cube_directional', 'models/block/template_command_block', 'atlases/blocks'].some(n => files.get(mc + n + '.json'))) return;

  const roles = ['front', 'back', 'side'];
  const keys = new Set<string>();
  const path = (role: string) => prefix + single18 + '_' + role + '.png';
  if (bindings) {
    const targets = new Set(roles.map(r => path(r).slice('assets/minecraft/'.length)));
    for (const [file, slot] of bindings) {
      if (!slot.face) continue;
      const faces = [slot, ...(slot.peers ?? [])].filter(f => targets.has(f.canonical));
      if (!faces.length) continue;
      const bytes = files.get(file) ?? files.get(file.replace(/\.png$/, '.tga'));
      // A texture set may provide the color separately. Its material channels
      // go through the existing Bedrock alignment check.
      if (bytes && !validCommandFace(bytes)) continue;
      for (const f of faces) keys.add('assets/minecraft/' + f.canonical);
    }
  } else if (packFormat && packFormat > 1) {
    const base = mc + 'textures/' + (packFormat < 4 ? 'blocks/' : 'block/');
    for (const role of roles) {
      const stem = base + 'command_block_' + role;
      const input = files.get(stem + '.png');
      const img = input && decodePngToRgbaSync(input);
      if (!img) continue;
      const validMeta = validCommandStrip(img, files.get(stem + '.png.mcmeta'));
      if (img.width !== img.height && !validMeta) continue;
      keys.add(path(role));
      if (validMeta) keys.add(path(role) + '.mcmeta');
      for (const suffix of ['_n.png', '_s.png']) {
        const material = files.get(stem + suffix);
        const dims = material && getPngDimensions(material);
        if (dims && dims.width === img.width && dims.height === img.height) keys.add(path(role).replace(/\.png$/, suffix));
      }
    }
  }
  if (keys.size) return (name: string) => keys.has(name);
}

export function makeLegacyCommandModel(present: (path: string) => boolean) {
  const ready = (role: string) => present(prefix + single18 + '_' + role + '.png');
  if (present(model18) || present(prefix + single18 + '.png') || !['front', 'back', 'side'].some(ready)) return;
  const texture = (role: string) => ready(role) ? single18 + '_' + role : single18;
  const directions = { north: 0, south: 0, east: 90, west: 270, up: 0, down: 180 };
  const faces = Object.fromEntries(Object.entries(directions).map(([side, rotation]) => [side, {
    texture: '#' + side, rotation, cullface: side, uv: [0, 0, 16, 16],
  }]));
  const front = texture('front'), back = texture('back'), side = texture('side');
  const textures = { particle: back, north: front, south: back, east: side, west: side, up: side, down: side };
  const bytes = encode({ textures, elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces }] });
  const incomplete = [front, back, side].includes(single18);
  return { path: model18, bytes, source: prefix + [front, back, side].find(t => t !== single18) + '.png',
    warning: 'Java 1.8 shows one fixed north-facing command block. Facing and conditional states are unavailable' +
      (incomplete ? '. The built-in texture fills missing faces' : '') };
}
