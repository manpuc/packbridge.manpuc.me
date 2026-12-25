import { decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, encodeRgbaToTgaSync, MAX_IMAGE_PIXELS } from './image';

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

// The 26.70 adult donkey uses the saddle, reins, bridle and bit boxes in
// geometry.horse.v3. Those six box nets do not intersect the body's UV faces.
const donkeySaddleBoxes = [
  [26, 0, 10, 9, 9], [32, 2, 0, 3, 16], [19, 0, 4, 5, 2],
  [0, 0, 6, 5, 7], [29, 5, 1, 2, 2],
] as const;

function visitDonkeySaddlePixels(width: number, visit: (offset: number) => void) {
  const scale = width / 64;
  for (const [u, v, w, h, d] of donkeySaddleBoxes) {
    for (const [x, y, faceWidth, faceHeight] of [[u + d, v, 2 * w, d], [u, v + d, 2 * (w + d), h]]) {
      for (let row = y * scale; row < (y + faceHeight) * scale; row++) {
        for (let col = x * scale; col < (x + faceWidth) * scale; col++) visit((row * width + col) * 4);
      }
    }
  }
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
    const original = rgba.slice();
    const secondary = new Uint8Array(rgba.length);
    if (toBedrock) {
      const saddleBytes = readPeer(JAVA_DONKEY_SADDLE);
      const saddle = saddleBytes && decodePngToRgbaSync(saddleBytes);
      if (!saddle || saddle.width !== width || saddle.height !== height) {
        return {
          files: [{ path: targetPath, bytes }],
          warning: 'Donkey saddle is absent or uses a different scale; only the body UVs were converted',
        };
      }
      // Source and target faces have the same coordinates. The Java saddle
      // supplies the separate texture fetched from the same-model UVs.
      visitDonkeySaddlePixels(width, (offset) => original.set(saddle.rgba.subarray(offset, offset + 4), offset));
      return { files: [{ path: targetPath, bytes: encodeRgbaToPngSync(width, height, original) }], merged: [JAVA_DONKEY_SADDLE] };
    }
    // The nets overlap each other in a few pixels. Read the immutable source.
    visitDonkeySaddlePixels(width, (offset) => {
      secondary.set(rgba.subarray(offset, offset + 4), offset);
      original.fill(0, offset, offset + 4);
    });
    return {
      files: [
        { path: targetPath, bytes: encodeRgbaToPngSync(width, height, original) },
        { path: JAVA_DONKEY_SADDLE, bytes: encodeRgbaToPngSync(width, height, secondary) },
      ],
    };
  }

  if (name === sheep + '_baby') return unsupported('Baby sheep has a separate model; its face mapping is not verified');
  return toBedrock ? packSheep(path, bytes, readPeer, legacyFur) : unpackSheep(path, bytes, legacyFur);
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

function unpackSheep(path: string, bytes: Uint8Array, legacyFur: boolean): TextureConversion {
  const image = readTexture(path, bytes);
  if (!image || !hasScale(image.width, image.height, 64, 64)) {
    return unsupported('Sheep texture does not match the combined vanilla body and wool atlas');
  }
  const half = image.rgba.length / 2;
  const body = image.rgba.slice(0, half);
  const wool = image.rgba.slice(half);
  const undercoat = new Uint8Array(half);
  const isTga = /\.tga$/i.test(path);
  let ambiguous = !isTga;
  for (let i = 0; i < half; i += 4) {
    if (isTga && body[i + 3] === 3) body[i + 3] = 255;
    else if (isTga && body[i + 3] === 255) undercoat.set(body.subarray(i, i + 4), i);
    else if (body[i + 3] !== 0) ambiguous = true;
  }
  const make = (suffix: string, rgba: Uint8Array) => ({
    path: java + sheep + suffix + '.png',
    bytes: encodeRgbaToPngSync(image.width, image.height / 2, rgba),
  });
  return {
    files: [make('', body), make(legacyFur ? '_fur' : '_wool', wool), ...(legacyFur || ambiguous ? [] : [make('_wool_undercoat', undercoat)])],
    warning: legacyFur ? 'This Java version uses sheep_fur without a separate dyed undercoat'
      : ambiguous ? 'Sheep texture has no unambiguous Bedrock TGA undercoat mask; body and wool were preserved' : undefined,
  };
}
