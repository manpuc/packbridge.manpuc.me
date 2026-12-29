import { type DecodedRgbaImage, decodeImageToRgbaSync, decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync, MAX_IMAGE_PIXELS } from './image';

export interface TextureConversion {
  files: Array<{ path: string; bytes: Uint8Array }>;
  merged?: string[];
  warning?: string;
  preserve?: boolean;
  zombieSourceHeight?: number;
}

const java = 'assets/minecraft/textures/entity/';
const bedrock = 'textures/entity/';
const sheep = 'sheep/sheep';
export const JAVA_DONKEY_SADDLE = java + 'equipment/donkey_saddle/saddle.png';
export const JAVA_DONKEY_BODY = java + 'horse/donkey.png';
export const LEGACY_BEDROCK_SADDLE_WARNING =
  'Legacy Bedrock shared saddle texture does not map to a single Java entity saddle';
export const UNSUPPORTED_JAVA_SADDLE_WARNING =
  'Per-entity Java saddle conversion is not supported for Bedrock 1.26.70 yet';

const UNSUPPORTED_JAVA_SADDLE_RE =
  /^assets\/minecraft\/textures\/entity\/equipment\/(?:camel_husk|camel|horse|mule|nautilus|pig|skeleton_horse|strider|zombie_horse)_saddle\/saddle\.(?:png|tga)$/i;
const LEGACY_BEDROCK_SADDLE_RE = /^textures\/entity\/saddle\.(?:png|tga)$/i;

export function isUnsupportedSaddlePath(path: string, toBedrock: boolean): boolean {
  return toBedrock ? UNSUPPORTED_JAVA_SADDLE_RE.test(path) : LEGACY_BEDROCK_SADDLE_RE.test(path);
}

// geometry.horse.v3, geometry.camel and geometry.camel_husk use the same
// saddle and bridle UVs as the separate Java equipment layers. Their
// saddle faces do not intersect body faces. Two reins can share a net.
const horseTack = [
  [26, 0, 10, 9, 9], [32, 2, 0, 3, 16], [19, 0, 4, 5, 2],
  [0, 0, 6, 5, 7], [29, 5, 1, 2, 2],
] as const;
const camelTack = [
  [74, 64, 9, 5, 11], [92, 114, 7, 3, 11], [0, 89, 15, 12, 27], [60, 87, 7, 8, 19],
  [21, 64, 7, 14, 7], [50, 64, 5, 5, 6], [74, 70, 1, 2, 2],
] as const;

function visitTackRows(width: number, camel: boolean, visit: (first: number, end: number) => void) {
  const scale = width / (camel ? 128 : 64);
  function rectangle(x: number, y: number, w: number, h: number) {
    if (!w) return;
    for (let row = y * scale; row < (y + h) * scale; row++) {
      const first = (row * width + x * scale) * 4;
      visit(first, first + w * scale * 4);
    }
  }
  for (const [u, v, w, h, d] of camel ? camelTack : horseTack) {
    rectangle(u + d, v, 2 * w, d);
    rectangle(u, v + d, 2 * (w + d), h);
  }
  // One planar rein covers [84,98.8), the others [98,128).
  if (camel) rectangle(84, 57, 44, 7);
}

// LabPBR alpha stores height or emission. Every channel on a sampled face
// matters, including RGB when the corresponding diffuse texel is transparent.
export function mountMaterialMap(body: Uint8Array, path: string, tack?: Uint8Array): Uint8Array | null {
  const camel = path.includes('/equipment/camel');
  const side = camel ? 128 : 64;
  const base = decodePngToRgbaSync(body);
  if (!base || !hasScale(base.width, base.height, side, side)) return null;
  const { width, height, rgba } = base;
  const layer = tack ? decodePngToRgbaSync(tack) : undefined;
  if (tack && (layer?.width !== width || layer.height !== height)) return null;
  const out = layer ? rgba : new Uint8Array(rgba.length);
  if (!layer && path.endsWith('_n.png')) {
    for (let i = 0; i < out.length; i += 4) out.set([128, 128, 255, 255], i);
  }
  const source = layer?.rgba ?? rgba;
  visitTackRows(width, camel, (start, end) => out.set(source.subarray(start, end), start));
  return encodeRgbaToPngSync(width, height, out);
}

export function sameVisibleSaddle(first: Uint8Array, second: Uint8Array): boolean {
  const a = decodePngToRgbaSync(first), b = decodePngToRgbaSync(second);
  if (!a || !b || a.width !== b.width || a.height !== b.height) return false;
  for (let p = 0; p < a.rgba.length; p += 4) {
    if (!a.rgba[p + 3] && !b.rgba[p + 3]) continue;
    for (let c = 0; c < 4; c++) if (a.rgba[p + c] !== b.rgba[p + c]) return false;
  }
  return true;
}

export function convertMountLayers(
  image: DecodedRgbaImage, target: string, equipment: string, toBedrock: boolean, saddle?: DecodedRgbaImage | null,
): TextureConversion {
  const { width, height, rgba } = image;
  const camel = equipment.includes('/equipment/camel');
  const file = (path: string, pixels: Uint8Array) => ({ path, bytes: encodeRgbaToPngSync(width, height, pixels) });
  const bodyOnly = (warning: string) => ({ files: [file(target, rgba)], warning });
  if (toBedrock && (!saddle || saddle.width !== width || saddle.height !== height)) {
    return bodyOnly('Matching saddle is missing or has a different resolution. Only the body was converted');
  }
  const body = rgba.slice();
  // On import, check for visible pixels not accounted for by the saddle UVs.
  // On export, split out those same faces. Always read from the immutable source.
  const layer = toBedrock ? saddle!.rgba.slice() : new Uint8Array(rgba.length);
  visitTackRows(width, camel, (start, end) => {
    if (toBedrock) {
      body.set(saddle!.rgba.subarray(start, end), start);
      layer.fill(0, start, end);
    } else {
      layer.set(rgba.subarray(start, end), start);
      body.fill(0, start, end);
    }
  });
  if (toBedrock) {
    if (layer.some((a, i) => i % 4 === 3 && a !== 0)) {
      return bodyOnly('Unexpected artwork outside the saddle faces. Only the body was converted');
    }
    return { files: [file(target, body)], merged: [equipment] };
  }
  return { files: [file(target, body), file(equipment, layer)] };
}

// The selected Java and sampled Bedrock adult zombies use the same box nets:
// head (0,0), body (16,16), arms (40,16), legs (0,16).
// Both models mirror the left limbs. The Java sheet's lower half is unused.
const zombieSize = 64;
const zombieBedrockHeight = 32;

function readTexture(path: string, bytes: Uint8Array) {
  return path.toLowerCase().endsWith('.tga') ? decodeTgaToRgba(bytes) : decodePngToRgbaSync(bytes);
}

function hasScale(width: number, height: number, vanillaWidth: number, vanillaHeight: number): boolean {
  return width % vanillaWidth === 0 && height === width / vanillaWidth * vanillaHeight;
}

function unsupported(warning: string): TextureConversion {
  return { files: [], warning };
}

/** The caller gates each layout independently. Never infer custom geometry. */
export function convertVanillaEntityTexture(
  path: string,
  bytes: Uint8Array,
  toBedrock: boolean,
  readPeer: (path: string) => Uint8Array | undefined,
  usesCustomModel: (entity: string, texture: string) => boolean,
  legacyFur: boolean,
  sheepSource?: 'png' | 'tga',
): TextureConversion | undefined {
  if (isUnsupportedSaddlePath(path, toBedrock)) {
    return unsupported(toBedrock ? UNSUPPORTED_JAVA_SADDLE_WARNING : LEGACY_BEDROCK_SADDLE_WARNING);
  }
  const root = toBedrock ? java : bedrock;
  if (!path.startsWith(root)) return;
  const name = path.slice(root.length).replace(/\.(?:png|tga)$/i, '');
  if (name === path.slice(root.length)) return;
  const zombie = /^zombie\/(zombie|husk)$/.exec(name);
  const donkey = /^(horse2?)\/(donkey(?:_baby)?)$/.exec(name);
  if (toBedrock && path === JAVA_DONKEY_SADDLE) {
    return unsupported('Donkey saddle requires the matching Java donkey texture');
  }
  const sheepTexture = /^sheep\/sheep(?:_wool(?:_undercoat)?|_fur|_baby)?$/.test(name);
  if (!zombie && !donkey && !sheepTexture) return;

  const entity = zombie?.[1] ?? (donkey ? 'donkey' : 'sheep');
  if (usesCustomModel(entity, path)) {
    return { files: [], preserve: true, warning: 'Custom model UVs preserved; vanilla entity texture conversion was not applied' };
  }

  if (zombie) {
    const image = readTexture(path, bytes);
    if (!image) return unsupported('Invalid zombie or husk texture');
    const inHeight = toBedrock ? zombieSize : zombieBedrockHeight;
    const outHeight = toBedrock ? zombieBedrockHeight : zombieSize;
    if (!hasScale(image.width, image.height, zombieSize, inHeight)) {
      return unsupported('Zombie or husk texture does not match the verified vanilla atlas');
    }
    const pixels = image.width * image.width * outHeight / zombieSize;
    if (pixels > MAX_IMAGE_PIXELS) return unsupported('Converted zombie or husk atlas exceeds the image pixel limit');
    const out = new Uint8Array(pixels * 4);
    out.set(image.rgba.subarray(0, out.length));
    const croppedArtwork = toBedrock && image.rgba.subarray(out.length).some((pixel, index) => index % 4 === 3 && pixel !== 0);
    return {
      files: [{ path: (toBedrock ? bedrock : java) + name + '.png', bytes: encodeRgbaToPngSync(image.width, out.length / (image.width * 4), out) }],
      zombieSourceHeight: image.height,
      warning: croppedArtwork ? 'Artwork outside the vanilla zombie or husk UVs was omitted from the Bedrock atlas' : undefined,
    };
  }

  if (donkey) {
    if (donkey[1] !== (toBedrock ? 'horse' : 'horse2')) {
      return unsupported('Legacy donkey texture does not use the modern donkey model UVs');
    }
    const image = readTexture(path, bytes);
    if (!image || !hasScale(image.width, image.height, 64, 64)) {
      return unsupported('Donkey texture does not match the verified 64×64 vanilla atlas');
    }
    const { width, height, rgba } = image;
    const targetPath = (toBedrock ? bedrock + 'horse2/' : java + 'horse/') + donkey[2] + '.png';
    if (donkey[2] === 'donkey_baby') {
      return { files: [{ path: targetPath, bytes: /\.tga$/i.test(path) ? encodeRgbaToPngSync(width, height, rgba) : bytes }] };
    }
    const saddle = toBedrock ? readPeer(JAVA_DONKEY_SADDLE) : undefined;
    return convertMountLayers(image, targetPath, JAVA_DONKEY_SADDLE, toBedrock, saddle && decodePngToRgbaSync(saddle));
  }

  if (name === sheep + '_baby') return unsupported('Baby sheep has a separate model; its face mapping is not verified');
  return toBedrock ? packSheep(path, bytes, readPeer, legacyFur) : unpackSheep(path, bytes, legacyFur, sheepSource);
}

function packSheep(
  path: string,
  bytes: Uint8Array,
  readPeer: (path: string) => Uint8Array | undefined,
  legacyFur: boolean,
): TextureConversion {
  const bodyPath = java + sheep + '.png';
  const woolPath = java + sheep + (legacyFur ? '_fur.png' : '_wool.png');
  const undercoatPath = java + sheep + '_wool_undercoat.png';
  // Without both sheets, writing the combined override would erase vanilla faces.
  if (path !== bodyPath) return unsupported('Sheep wool requires the matching Java body and wool textures');
  const wool = readPeer(woolPath);
  if (!wool) return unsupported('Sheep body requires the matching Java wool texture');
  const undercoat = legacyFur ? undefined : readPeer(undercoatPath);
  const body = decodePngToRgbaSync(bytes);
  const coat = decodePngToRgbaSync(wool);
  const under = undercoat && decodePngToRgbaSync(undercoat);
  if (!body || !coat || !hasScale(body.width, body.height, 64, 32) ||
      body.width !== coat.width || body.height !== coat.height ||
      (undercoat && (!under || under.width !== body.width || under.height !== body.height))) {
    return unsupported('Sheep body, wool and optional undercoat must share a vanilla 64×32 scale');
  }
  const out = new Uint8Array(body.rgba.length * 2);
  out.set(coat.rgba, body.rgba.length);
  for (let i = 0; i < body.rgba.length; i += 4) {
    const overlay = under?.rgba[i + 3] ?? 0;
    const base = body.rgba[i + 3];
    if ((base !== 0 && base !== 255) || (overlay !== 0 && overlay !== 255)) {
      return unsupported('Bedrock sheep mask cannot represent partially transparent body or undercoat pixels');
    }
    const selected = overlay ? under!.rgba : body.rgba;
    out.set(selected.subarray(i, i + 3), i);
    // The Bedrock sheep material keeps the body pixels marked 3 untinted.
    out[i + 3] = overlay ? 255 : base ? 3 : 0;
  }
  return {
    files: [{ path: bedrock + sheep + '.tga', bytes: encodeRgbaToTgaSync(body.width, body.height * 2, out) }],
    merged: [woolPath, ...(undercoat ? [undercoatPath] : [])],
    warning: undercoat || legacyFur ? undefined : 'No Java sheep undercoat was supplied; only the supplied body and wool were combined',
  };
}

// Some adult sheep packs encode the untinted face and feet at 2/255 instead
// of 3/255. Require both nets, a dyed torso and a discrete TGA mask. Never
// use a low-alpha threshold on arbitrary artwork or on the wool half.
function hasSheepSkinMask2(body: Uint8Array, width: number): boolean {
  const scale = width / 64;
  let head = false, feet = false, torso = false;
  for (let i = 3; i < body.length; i += 4) {
    const alpha = body[i];
    if (alpha === 0 || alpha === 3) continue;
    const pixel = (i - 3) / 4;
    const x = Math.floor(pixel % width / scale);
    const y = Math.floor(pixel / width / scale);
    if (alpha === 255) {
      if (x >= 28 && x < 56 && y >= 14 && y < 30) torso = true;
      continue;
    }
    if (alpha !== 2) return false;
    if (y < 8 ? x >= 8 && x < 20 : y < 14 && x < 28) head = true;
    else if (y >= 16 && (y < 20 ? x >= 4 && x < 12 : x < 16)) feet = true;
    else return false;
  }
  return head && feet && torso;
}

function unpackSheep(path: string, bytes: Uint8Array, legacyFur: boolean, source?: 'png' | 'tga'): TextureConversion {
  const image = decodeImageToRgbaSync(bytes);
  if (!image || !hasScale(image.width, image.height, 64, 64)) {
    return unsupported('Sheep texture does not match the combined vanilla body and wool atlas');
  }
  const half = image.rgba.length / 2;
  const body = image.rgba.slice(0, half);
  const wool = image.rgba.slice(half);
  const undercoat = new Uint8Array(half);
  // An explicitly referenced TGA can arrive as a virtual PNG after layer resolution.
  const isTga = source ? source === 'tga' : /\.tga$/i.test(path);
  const skin2 = source === 'tga' && hasSheepSkinMask2(body, image.width);
  let ambiguous = !isTga;
  for (let i = 0; i < half; i += 4) {
    if (isTga && (body[i + 3] === 3 || (skin2 && body[i + 3] === 2))) body[i + 3] = 255;
    else if (isTga && body[i + 3] === 255) undercoat.set(body.subarray(i, i + 4), i);
    else if (body[i + 3] !== 0) ambiguous = true;
  }
  const make = (suffix: string, rgba: Uint8Array) => ({
    path: java + sheep + suffix + '.png',
    bytes: encodeRgbaToPngSync(image.width, image.height / 2, rgba),
  });
  return {
    files: [make('', body), make(legacyFur ? '_fur' : '_wool', wool), ...(legacyFur || ambiguous ? [] : [make('_wool_undercoat', undercoat)])],
    warning: [
      skin2 && 'Interpreted adult sheep TGA alpha 2 on the head and feet as untinted skin',
      ambiguous && 'Sheep texture has no unambiguous Bedrock TGA undercoat mask; body and wool were preserved',
      legacyFur && 'This Java version uses sheep_fur without a separate dyed undercoat',
    ].filter(Boolean).join('. ') || undefined,
  };
}
