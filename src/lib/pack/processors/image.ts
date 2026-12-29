/**
 * Converts Truevision TGA (TARGA) images (uncompressed & RLE, 15/16/24/32-bit true-color,
 * 8/16-bit grayscale, color-mapped) into PNG binary data using fflate zlib encoding.
 */

import { inflateSync, unzlibSync, zlibSync } from 'fflate';

export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 4096 * 4096;

export interface DecodedRgbaImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export function decodeTgaToRgba(data: Uint8Array): DecodedRgbaImage | null {
  if (data.length < 18) return null;

  const idLength = data[0];
  const colorMapType = data[1];
  const imageType = data[2];

  // Supported types: 1 (Uncompressed Color-Mapped), 2 (Uncompressed True-Color),
  // 3 (Uncompressed Grayscale), 9 (RLE Color-Mapped), 10 (RLE True-Color), 11 (RLE Grayscale)
  if (![1, 2, 3, 9, 10, 11].includes(imageType)) {
    return null;
  }
  if (colorMapType !== 0 && colorMapType !== 1) {
    return null;
  }

  const colorMapOrigin = data[3] | (data[4] << 8);
  const colorMapLength = data[5] | (data[6] << 8);
  const colorMapDepth = data[7];

  const width = data[12] | (data[13] << 8);
  const height = data[14] | (data[15] << 8);
  const pixelDepth = data[16];
  const descriptor = data[17];

  if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return null;
  }

  const isColorMapped = imageType === 1 || imageType === 9;
  const isTrueColor = imageType === 2 || imageType === 10;
  const isGrayscale = imageType === 3 || imageType === 11;

  const validDepth =
    (isColorMapped && (pixelDepth === 8 || pixelDepth === 16)) ||
    (isTrueColor && [15, 16, 24, 32].includes(pixelDepth)) ||
    (isGrayscale && (pixelDepth === 8 || pixelDepth === 16));
  if (!validDepth) {
    return null;
  }

  const bytesPerPixel = Math.ceil(pixelDepth / 8);
  const alphaBits = descriptor & 0x0f;
  const isTopOrigin = (descriptor & 0x20) !== 0;
  const isRightOrigin = (descriptor & 0x10) !== 0;

  let offset = 18 + idLength;
  if (offset >= data.length) return null;

  let palette: Uint8Array | null = null;
  if (colorMapType === 1) {
    if (colorMapLength > 0 && ![15, 16, 24, 32].includes(colorMapDepth)) {
      return null;
    }
    const cmapBytesPerEntry = Math.ceil(colorMapDepth / 8);
    const cmapTotalBytes = colorMapLength * cmapBytesPerEntry;
    if (offset + cmapTotalBytes > data.length) return null;
    if (isColorMapped) {
      if (colorMapLength === 0) return null;
      palette = new Uint8Array((colorMapOrigin + colorMapLength) * 4);
      for (let i = 0; i < colorMapLength; i++) {
        const entryOffset = offset + i * cmapBytesPerEntry;
        const dst = (colorMapOrigin + i) * 4;
        if (cmapBytesPerEntry === 4) {
          palette[dst] = data[entryOffset + 2];
          palette[dst + 1] = data[entryOffset + 1];
          palette[dst + 2] = data[entryOffset];
          palette[dst + 3] = data[entryOffset + 3];
        } else if (cmapBytesPerEntry === 3) {
          palette[dst] = data[entryOffset + 2];
          palette[dst + 1] = data[entryOffset + 1];
          palette[dst + 2] = data[entryOffset];
          palette[dst + 3] = 255;
        } else if (cmapBytesPerEntry === 2) {
          const v = data[entryOffset] | (data[entryOffset + 1] << 8);
          const r5 = (v >> 10) & 0x1f;
          const g5 = (v >> 5) & 0x1f;
          const b5 = v & 0x1f;
          palette[dst] = (r5 << 3) | (r5 >> 2);
          palette[dst + 1] = (g5 << 3) | (g5 >> 2);
          palette[dst + 2] = (b5 << 3) | (b5 >> 2);
          palette[dst + 3] = colorMapDepth === 16 && alphaBits === 1 ? ((v & 0x8000) ? 255 : 0) : 255;
        }
      }
    }
    offset += cmapTotalBytes;
  } else if (isColorMapped) {
    return null;
  }

  const totalPixels = width * height;
  if (totalPixels > MAX_IMAGE_PIXELS) return null;
  const isRle = imageType === 9 || imageType === 10 || imageType === 11;
  if (!isRle && offset + totalPixels * bytesPerPixel > data.length) return null;
  const rgba = new Uint8Array(totalPixels * 4);
  const directOrder = isTopOrigin && !isRightOrigin;

  let pixelIndex = 0;

  const readPixelInto = (srcOffset: number, dstPixelIdx: number) => {
    let dst: number;
    if (directOrder) {
      dst = dstPixelIdx * 4;
    } else {
      const rawY = (dstPixelIdx / width) | 0;
      const rawX = dstPixelIdx - rawY * width;
      const dstY = isTopOrigin ? rawY : height - 1 - rawY;
      const dstX = isRightOrigin ? width - 1 - rawX : rawX;
      dst = (dstY * width + dstX) * 4;
    }

    if (isColorMapped && palette) {
      const idx = bytesPerPixel === 2
        ? (data[srcOffset] | (data[srcOffset + 1] << 8))
        : data[srcOffset];
      const pIdx = idx * 4;
      if (pIdx + 3 < palette.length) {
        rgba[dst] = palette[pIdx];
        rgba[dst + 1] = palette[pIdx + 1];
        rgba[dst + 2] = palette[pIdx + 2];
        rgba[dst + 3] = palette[pIdx + 3];
      }
    } else if (isGrayscale) {
      const v = data[srcOffset];
      rgba[dst] = v;
      rgba[dst + 1] = v;
      rgba[dst + 2] = v;
      rgba[dst + 3] = bytesPerPixel === 2 ? data[srcOffset + 1] : 255;
    } else if (bytesPerPixel === 4) {
      rgba[dst] = data[srcOffset + 2];     // R
      rgba[dst + 1] = data[srcOffset + 1]; // G
      rgba[dst + 2] = data[srcOffset];     // B
      rgba[dst + 3] = data[srcOffset + 3]; // A
    } else if (bytesPerPixel === 3) {
      rgba[dst] = data[srcOffset + 2];     // R
      rgba[dst + 1] = data[srcOffset + 1]; // G
      rgba[dst + 2] = data[srcOffset];     // B
      rgba[dst + 3] = 255;
    } else {
      const v = data[srcOffset] | (data[srcOffset + 1] << 8);
      const r5 = (v >> 10) & 0x1f;
      const g5 = (v >> 5) & 0x1f;
      const b5 = v & 0x1f;
      rgba[dst] = (r5 << 3) | (r5 >> 2);
      rgba[dst + 1] = (g5 << 3) | (g5 >> 2);
      rgba[dst + 2] = (b5 << 3) | (b5 >> 2);
      rgba[dst + 3] = pixelDepth === 16 && alphaBits === 1 ? ((v & 0x8000) ? 255 : 0) : 255;
    }
  };

  if (!isRle) {
    for (let i = 0; i < totalPixels; i++) {
      readPixelInto(offset, i);
      offset += bytesPerPixel;
    }
  } else {
    while (pixelIndex < totalPixels && offset < data.length) {
      const header = data[offset++];
      const count = (header & 0x7f) + 1;
      if ((header & 0x80) !== 0) {
        // RLE packet
        if (offset + bytesPerPixel > data.length) return null;
        for (let i = 0; i < count && pixelIndex < totalPixels; i++) {
          readPixelInto(offset, pixelIndex++);
        }
        offset += bytesPerPixel;
      } else {
        // Raw packet
        if (offset + count * bytesPerPixel > data.length) return null;
        for (let i = 0; i < count && pixelIndex < totalPixels; i++) {
          readPixelInto(offset, pixelIndex++);
          offset += bytesPerPixel;
        }
      }
    }
    if (pixelIndex < totalPixels) return null;
  }

  return { width, height, rgba };
}

// CRC32 table for pure-JS PNG encoder fallback
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// For a selected pack icon that will be copied verbatim, check the container
// too. A decoder may accept a truncated stream, e.g. after the final IDAT.
export function hasCompletePngChunks(bytes: Uint8Array): boolean {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 57 || data.getUint32(0) !== 0x89504e47 || data.getUint32(4) !== 0x0d0a1a0a ||
      data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452) return false;
  if (![1,2,4,8,16].includes(bytes[24]) || ![0,2,3,4,6].includes(bytes[25]) ||
      (bytes[24] < 8 && bytes[25] !== 0 && bytes[25] !== 3) || (bytes[25] === 3 && bytes[24] === 16) ||
      bytes[26] || bytes[27] || bytes[28] > 1) return false;
  let hasData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = data.getUint32(offset);
    const end = offset + 8 + length;
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== data.getUint32(end)) return false;
    const type = data.getUint32(offset + 4);
    if (type === 0x49444154 && length > 0) hasData = true;
    if (type === 0x49454e44) return hasData && !length && end + 4 === bytes.length;
    offset = end + 4;
  }
  return false;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

export function encodeRgbaToPngSync(width: number, height: number, rgba: Uint8Array): Uint8Array {
  return encodePng8(width, height, rgba, 4);
}

export function encodeGrayscaleToPngSync(width: number, height: number, gray: Uint8Array): Uint8Array {
  return encodePng8(width, height, gray, 1);
}

function encodePng8(width: number, height: number, pixels: Uint8Array, channels: 1 | 4): Uint8Array {
  if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (pixels.length < width * height * channels) {
    throw new Error(`${channels === 4 ? 'RGBA' : 'Grayscale'} buffer too small for ${width}x${height} PNG`);
  }
  const stride = width * channels;
  const rawScanlines = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    rawScanlines.set(pixels.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = zlibSync(rawScanlines, { level: 6 });

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // Bit depth 8
  ihdrData[9] = channels === 4 ? 6 : 0; // RGBA or grayscale
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', compressed);
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(signature.length + ihdr.length + idat.length + iend.length);
  let pos = 0;
  out.set(signature, pos); pos += signature.length;
  out.set(ihdr, pos); pos += ihdr.length;
  out.set(idat, pos); pos += idat.length;
  out.set(iend, pos);
  return out;
}

/**
 * Encodes RGBA pixel data into an uncompressed 32-bit BGRA TGA (bottom-left origin, 8-bit alpha).
 */
export function encodeRgbaToTgaSync(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw new Error(`Invalid TGA dimensions: ${width}x${height}`);
  }
  const pixelCount = width * height;
  if (rgba.length < pixelCount * 4) {
    throw new Error(`RGBA buffer too small for ${width}x${height} TGA`);
  }

  const out = new Uint8Array(18 + pixelCount * 4);
  out[2] = 2; // Uncompressed True-Color
  out[12] = width & 0xff;
  out[13] = (width >> 8) & 0xff;
  out[14] = height & 0xff;
  out[15] = (height >> 8) & 0xff;
  out[16] = 32; // 32-bit BGRA
  out[17] = 0x08; // bottom-left origin, 8-bit alpha

  let dst = 18;
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    for (let x = 0; x < width; x++) {
      const sIdx = srcRow + x * 4;
      out[dst++] = rgba[sIdx + 2]; // B
      out[dst++] = rgba[sIdx + 1]; // G
      out[dst++] = rgba[sIdx];     // R
      out[dst++] = rgba[sIdx + 3]; // A
    }
  }
  return out;
}

export function isValidPngHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length > 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

export function getPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!isValidPngHeader(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return null;
  }
  return { width, height };
}

export function convertTgaToPng(tgaBytes: Uint8Array): Uint8Array | null {
  // Check if file is already a valid PNG (some packs name PNG files with .tga extension)
  if (isValidPngHeader(tgaBytes)) {
    return tgaBytes;
  }

  const decoded = decodeTgaToRgba(tgaBytes);
  if (!decoded) return null;

  return encodeRgbaToPngSync(decoded.width, decoded.height, decoded.rgba);
}

/**
 * Ensures textures placed into Java's mipmapped `blocks` atlas (`assets/minecraft/textures/block/`)
 * have width and height divisible by 16 (2^4 for 4 mipmap levels).
 * Legacy Bedrock unused block textures (`bed_feet_*`, `bed_head_*`, `conduit_base`) are rejected (null),
 * while off-by-1/off-by-2 Bedrock block textures (e.g. `16x17` or `32x34` `end_gateway`) are cropped/padded to a 16x multiple.
 */
export function normalizeJavaBlockAtlasPng(
  targetPath: string,
  pngBytes: Uint8Array,
  decodePngSync: (data: Uint8Array) => DecodedRgbaImage | null = decodePngToRgbaSync
): Uint8Array | null {
  if (!/^assets\/minecraft\/textures\/(blocks?|entity\/conduit)\//.test(targetPath)) {
    return pngBytes;
  }
  const baseName = targetPath.split('/').pop() || '';
  if (/^(bed_feet_|bed_head_|conduit_base)/.test(baseName)) {
    return null;
  }
  const dims = getPngDimensions(pngBytes);
  if (!dims) return null;

  if (targetPath.startsWith('assets/minecraft/textures/entity/conduit/')) {
    if (baseName.startsWith('base')) {
      // Vanilla Java conduit/base.png is 32x16; Bedrock conduit_base.png is 24x12 (unpadded box UV) or 32x16
      if (dims.width % 16 === 0 && dims.height % 16 === 0) return pngBytes;
      const decoded = decodePngSync(pngBytes);
      if (!decoded) return null;
      const scale = Math.max(1, Math.round(decoded.height / 12));
      const targetW = 32 * scale;
      const targetH = 16 * scale;
      if (targetW > MAX_IMAGE_DIMENSION || targetH > MAX_IMAGE_DIMENSION || targetW * targetH > MAX_IMAGE_PIXELS) {
        return null;
      }
      const outRgba = new Uint8Array(targetW * targetH * 4);
      const copyW = Math.min(decoded.width, targetW);
      const copyH = Math.min(decoded.height, targetH);
      for (let y = 0; y < copyH; y++) {
        const srcRow = y * decoded.width * 4;
        const dstRow = y * targetW * 4;
        outRgba.set(decoded.rgba.subarray(srcRow, srcRow + copyW * 4), dstRow);
      }
      return encodeRgbaToPngSync(targetW, targetH, outRgba);
    }
    if (baseName.startsWith('open_eye') || baseName.startsWith('closed_eye')) {
      // Vanilla Java conduit/open_eye.png & closed_eye.png are 8x8 on a 16x16 canvas
      if (dims.width % 16 === 0 && dims.height % 16 === 0) return pngBytes;
      const decoded = decodePngSync(pngBytes);
      if (!decoded) return null;
      const scale = Math.max(1, Math.round(decoded.width / 8));
      const targetW = 16 * scale;
      const targetH = 16 * scale;
      if (targetW > MAX_IMAGE_DIMENSION || targetH > MAX_IMAGE_DIMENSION || targetW * targetH > MAX_IMAGE_PIXELS) {
        return null;
      }
      const outRgba = new Uint8Array(targetW * targetH * 4);
      const copyW = Math.min(decoded.width, targetW);
      const copyH = Math.min(decoded.height, targetH);
      for (let y = 0; y < copyH; y++) {
        const srcRow = y * decoded.width * 4;
        const dstRow = y * targetW * 4;
        outRgba.set(decoded.rgba.subarray(srcRow, srcRow + copyW * 4), dstRow);
      }
      return encodeRgbaToPngSync(targetW, targetH, outRgba);
    }
  }

  if (dims.width % 16 === 0 && dims.height % 16 === 0) {
    return pngBytes;
  }

  const decoded = decodePngSync(pngBytes);
  if (!decoded) return null;

  if (decoded.height > decoded.width && decoded.height % decoded.width === 0) {
    const frameCount = decoded.height / decoded.width;
    const targetFrame = Math.max(16, Math.round(decoded.width / 16) * 16);
    const targetH = targetFrame * frameCount;
    if (targetFrame > MAX_IMAGE_DIMENSION || targetH > MAX_IMAGE_DIMENSION || targetFrame * targetH > MAX_IMAGE_PIXELS) {
      return null;
    }
    const outRgba = new Uint8Array(targetFrame * targetH * 4);
    for (let f = 0; f < frameCount; f++) {
      const srcYBase = f * decoded.width;
      const dstYBase = f * targetFrame;
      for (let y = 0; y < targetFrame; y++) {
        const srcY = srcYBase + Math.min(decoded.width - 1, Math.floor((y * decoded.width) / targetFrame));
        for (let x = 0; x < targetFrame; x++) {
          const srcX = Math.min(decoded.width - 1, Math.floor((x * decoded.width) / targetFrame));
          const srcIdx = (srcY * decoded.width + srcX) * 4;
          const dstIdx = ((dstYBase + y) * targetFrame + x) * 4;
          outRgba[dstIdx] = decoded.rgba[srcIdx];
          outRgba[dstIdx + 1] = decoded.rgba[srcIdx + 1];
          outRgba[dstIdx + 2] = decoded.rgba[srcIdx + 2];
          outRgba[dstIdx + 3] = decoded.rgba[srcIdx + 3];
        }
      }
    }
    return encodeRgbaToPngSync(targetFrame, targetH, outRgba);
  }

  const targetW = Math.max(16, Math.round(decoded.width / 16) * 16);
  const targetH = Math.max(16, Math.round(decoded.height / 16) * 16);
  if (targetW > MAX_IMAGE_DIMENSION || targetH > MAX_IMAGE_DIMENSION || targetW * targetH > MAX_IMAGE_PIXELS) {
    return null;
  }
  const outRgba = new Uint8Array(targetW * targetH * 4);
  const scaleX = targetW > decoded.width;
  const scaleY = targetH > decoded.height;

  for (let y = 0; y < targetH; y++) {
    const srcY = scaleY
      ? Math.min(decoded.height - 1, Math.floor((y * decoded.height) / targetH))
      : Math.min(y, decoded.height - 1);
    for (let x = 0; x < targetW; x++) {
      const srcX = scaleX
        ? Math.min(decoded.width - 1, Math.floor((x * decoded.width) / targetW))
        : Math.min(x, decoded.width - 1);
      const srcIdx = (srcY * decoded.width + srcX) * 4;
      const dstIdx = (y * targetW + x) * 4;
      outRgba[dstIdx] = decoded.rgba[srcIdx];
      outRgba[dstIdx + 1] = decoded.rgba[srcIdx + 1];
      outRgba[dstIdx + 2] = decoded.rgba[srcIdx + 2];
      outRgba[dstIdx + 3] = decoded.rgba[srcIdx + 3];
    }
  }

  return encodeRgbaToPngSync(targetW, targetH, outRgba);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-JS synchronous PNG decoder (supports 1/2/4/8/16-bit Grayscale, RGB, Palette, Grayscale+Alpha, RGBA, and Adam7 interlace).
 * Primary path for PBR data maps (MER/normal/heightmap) where pixel values are raw data:
 * Canvas decoding can alter values via color management or premultiplied alpha, and Worker
 * environments without OffscreenCanvas still require synchronous decoding.
 */
export function decodePngToRgbaSync(data: Uint8Array): DecodedRgbaImage | null {
  if (
    data.length < 33 ||
    data[0] !== 0x89 ||
    data[1] !== 0x50 ||
    data[2] !== 0x4e ||
    data[3] !== 0x47
  ) {
    return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatParts: Uint8Array[] = [];
  let totalIdatLen = 0;

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      data[offset + 4],
      data[offset + 5],
      data[offset + 6],
      data[offset + 7]
    );
    const chunkStart = offset + 8;
    if (chunkStart + length + 4 > data.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = view.getUint32(chunkStart, false);
      height = view.getUint32(chunkStart + 4, false);
      bitDepth = data[chunkStart + 8];
      colorType = data[chunkStart + 9];
      interlace = data[chunkStart + 12];
    } else if (type === 'PLTE') {
      palette = data.subarray(chunkStart, chunkStart + length);
    } else if (type === 'tRNS') {
      trns = data.subarray(chunkStart, chunkStart + length);
    } else if (type === 'IDAT') {
      idatParts.push(data.subarray(chunkStart, chunkStart + length));
      totalIdatLen += length;
    } else if (type === 'IEND') {
      break;
    }

    offset = chunkStart + length + 4;
  }

  const isInterlaced = interlace === 1;
  if (
    width <= 0 ||
    height <= 0 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS ||
    ![1, 2, 4, 8, 16].includes(bitDepth) ||
    (bitDepth < 8 && colorType !== 0 && colorType !== 3) ||
    (bitDepth === 16 && colorType === 3) ||
    (colorType === 3 && !palette) ||
    (interlace !== 0 && interlace !== 1) ||
    totalIdatLen === 0 ||
    totalIdatLen > MAX_IMAGE_PIXELS * 8
  ) {
    return null;
  }

  const channels =
    colorType === 6 ? 4 :
    colorType === 2 ? 3 :
    colorType === 4 ? 2 :
    colorType === 0 || colorType === 3 ? 1 : 0;

  if (channels === 0) return null;

  const bpp = Math.max(1, (channels * bitDepth) >> 3);
  const ADAM7_X0 = [0, 4, 0, 2, 0, 1, 0];
  const ADAM7_DX = [8, 8, 4, 4, 2, 2, 1];
  const ADAM7_Y0 = [0, 0, 4, 0, 2, 0, 1];
  const ADAM7_DY = [8, 8, 8, 4, 4, 2, 2];

  const passSpecs: Array<{ pw: number; ph: number; stride: number; x0: number; dx: number; y0: number; dy: number }> = [];
  let expectedLen = 0;
  if (!isInterlaced) {
    const stride = Math.ceil((width * channels * bitDepth) / 8);
    passSpecs.push({ pw: width, ph: height, stride, x0: 0, dx: 1, y0: 0, dy: 1 });
    expectedLen = (stride + 1) * height;
  } else {
    for (let p = 0; p < 7; p++) {
      const pw = Math.ceil((width - ADAM7_X0[p]) / ADAM7_DX[p]);
      const ph = Math.ceil((height - ADAM7_Y0[p]) / ADAM7_DY[p]);
      if (pw > 0 && ph > 0) {
        const stride = Math.ceil((pw * channels * bitDepth) / 8);
        passSpecs.push({ pw, ph, stride, x0: ADAM7_X0[p], dx: ADAM7_DX[p], y0: ADAM7_Y0[p], dy: ADAM7_DY[p] });
        expectedLen += (stride + 1) * ph;
      }
    }
  }

  let compressed: Uint8Array;
  if (idatParts.length === 1) {
    compressed = idatParts[0];
  } else {
    compressed = new Uint8Array(totalIdatLen);
    let pos = 0;
    for (const part of idatParts) {
      compressed.set(part, pos);
      pos += part.length;
    }
  }

  let rawScanlines: Uint8Array;
  try {
    rawScanlines = unzlibSync(compressed, { out: new Uint8Array(expectedLen) });
  } catch {
    try {
      rawScanlines = inflateSync(compressed, { out: new Uint8Array(expectedLen) });
    } catch {
      return null;
    }
  }

  if (rawScanlines.length < expectedLen) return null;

  const unfilterPass = (srcOffset: number, ph: number, stride: number): Uint8Array | null => {
    const unfiltered = new Uint8Array(stride * ph);
    for (let y = 0; y < ph; y++) {
      const srcRow = srcOffset + y * (stride + 1);
      const dstRow = y * stride;
      const prevRow = (y - 1) * stride;
      const filter = rawScanlines[srcRow];

      switch (filter) {
        case 0:
          unfiltered.set(rawScanlines.subarray(srcRow + 1, srcRow + 1 + stride), dstRow);
          break;
        case 1: {
          const head = Math.min(bpp, stride);
          unfiltered.set(rawScanlines.subarray(srcRow + 1, srcRow + 1 + head), dstRow);
          for (let x = head; x < stride; x++) {
            unfiltered[dstRow + x] = (rawScanlines[srcRow + 1 + x] + unfiltered[dstRow + x - bpp]) & 0xff;
          }
          break;
        }
        case 2:
          if (y === 0) {
            unfiltered.set(rawScanlines.subarray(srcRow + 1, srcRow + 1 + stride), dstRow);
          } else {
            for (let x = 0; x < stride; x++) {
              unfiltered[dstRow + x] = (rawScanlines[srcRow + 1 + x] + unfiltered[prevRow + x]) & 0xff;
            }
          }
          break;
        case 3:
          for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? unfiltered[dstRow + x - bpp] : 0;
            const b = y > 0 ? unfiltered[prevRow + x] : 0;
            unfiltered[dstRow + x] = (rawScanlines[srcRow + 1 + x] + ((a + b) >>> 1)) & 0xff;
          }
          break;
        case 4:
          for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? unfiltered[dstRow + x - bpp] : 0;
            const b = y > 0 ? unfiltered[prevRow + x] : 0;
            const c = y > 0 && x >= bpp ? unfiltered[prevRow + x - bpp] : 0;
            unfiltered[dstRow + x] = (rawScanlines[srcRow + 1 + x] + paethPredictor(a, b, c)) & 0xff;
          }
          break;
        default:
          return null;
      }
    }
    return unfiltered;
  };

  const passToRgba = (unfiltered: Uint8Array, pw: number, ph: number, stride: number): Uint8Array => {
    if (colorType === 6 && bitDepth === 8) {
      return unfiltered;
    }
    const totalPixels = pw * ph;
    const rgba = new Uint8Array(totalPixels * 4);

    if (bitDepth === 16) {
      if (colorType === 6) {
        for (let i = 0; i < totalPixels; i++) {
          const s = i * 8;
          const d = i * 4;
          rgba[d] = unfiltered[s];
          rgba[d + 1] = unfiltered[s + 2];
          rgba[d + 2] = unfiltered[s + 4];
          rgba[d + 3] = unfiltered[s + 6];
        }
      } else if (colorType === 2) {
        const hasTrns = trns !== null && trns.length >= 6;
        const trnsR = hasTrns ? (trns![0] << 8) | trns![1] : -1;
        const trnsG = hasTrns ? (trns![2] << 8) | trns![3] : -1;
        const trnsB = hasTrns ? (trns![4] << 8) | trns![5] : -1;
        for (let i = 0; i < totalPixels; i++) {
          const s = i * 6;
          const d = i * 4;
          const r16 = (unfiltered[s] << 8) | unfiltered[s + 1];
          const g16 = (unfiltered[s + 2] << 8) | unfiltered[s + 3];
          const b16 = (unfiltered[s + 4] << 8) | unfiltered[s + 5];
          rgba[d] = unfiltered[s];
          rgba[d + 1] = unfiltered[s + 2];
          rgba[d + 2] = unfiltered[s + 4];
          rgba[d + 3] = hasTrns && r16 === trnsR && g16 === trnsG && b16 === trnsB ? 0 : 255;
        }
      } else if (colorType === 0) {
        const hasTrns = trns !== null && trns.length >= 2;
        const trnsGray = hasTrns ? (trns![0] << 8) | trns![1] : -1;
        for (let i = 0; i < totalPixels; i++) {
          const s = i * 2;
          const d = i * 4;
          const v16 = (unfiltered[s] << 8) | unfiltered[s + 1];
          const v = unfiltered[s];
          rgba[d] = v;
          rgba[d + 1] = v;
          rgba[d + 2] = v;
          rgba[d + 3] = hasTrns && v16 === trnsGray ? 0 : 255;
        }
      } else if (colorType === 4) {
        for (let i = 0; i < totalPixels; i++) {
          const s = i * 4;
          const d = i * 4;
          const v = unfiltered[s];
          rgba[d] = v;
          rgba[d + 1] = v;
          rgba[d + 2] = v;
          rgba[d + 3] = unfiltered[s + 2];
        }
      }
      return rgba;
    }

    let samples = unfiltered;
    if (bitDepth < 8) {
      samples = new Uint8Array(pw * ph);
      const mask = (1 << bitDepth) - 1;
      const pixelsPerByte = 8 / bitDepth;
      for (let y = 0; y < ph; y++) {
        const rowOffset = y * stride;
        for (let x = 0; x < pw; x++) {
          const byteVal = unfiltered[rowOffset + Math.floor(x / pixelsPerByte)];
          const shift = (pixelsPerByte - 1 - (x % pixelsPerByte)) * bitDepth;
          samples[y * pw + x] = (byteVal >>> shift) & mask;
        }
      }
    }

    if (colorType === 2) {
      const hasTrns = trns !== null && trns.length >= 6;
      const trnsR = hasTrns ? (trns![0] << 8) | trns![1] : -1;
      const trnsG = hasTrns ? (trns![2] << 8) | trns![3] : -1;
      const trnsB = hasTrns ? (trns![4] << 8) | trns![5] : -1;
      for (let i = 0; i < totalPixels; i++) {
        const s = i * 3;
        const d = i * 4;
        const r = samples[s];
        const g = samples[s + 1];
        const b = samples[s + 2];
        rgba[d] = r;
        rgba[d + 1] = g;
        rgba[d + 2] = b;
        rgba[d + 3] = hasTrns && r === trnsR && g === trnsG && b === trnsB ? 0 : 255;
      }
    } else if (colorType === 0) {
      const hasTrns = trns !== null && trns.length >= 2;
      const trnsGray = hasTrns ? (trns![0] << 8) | trns![1] : -1;
      const scale = 255 / ((1 << bitDepth) - 1);
      for (let i = 0; i < totalPixels; i++) {
        const raw = samples[i];
        const v = Math.round(raw * scale);
        const d = i * 4;
        rgba[d] = v;
        rgba[d + 1] = v;
        rgba[d + 2] = v;
        rgba[d + 3] = hasTrns && raw === trnsGray ? 0 : 255;
      }
    } else if (colorType === 4) {
      for (let i = 0; i < totalPixels; i++) {
        const s = i * 2;
        const d = i * 4;
        const v = samples[s];
        rgba[d] = v;
        rgba[d + 1] = v;
        rgba[d + 2] = v;
        rgba[d + 3] = samples[s + 1];
      }
    } else if (colorType === 3 && palette) {
      for (let i = 0; i < totalPixels; i++) {
        const idx = samples[i];
        const pIdx = idx * 3;
        const d = i * 4;
        rgba[d] = pIdx < palette.length ? palette[pIdx] : 0;
        rgba[d + 1] = pIdx + 1 < palette.length ? palette[pIdx + 1] : 0;
        rgba[d + 2] = pIdx + 2 < palette.length ? palette[pIdx + 2] : 0;
        rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    }

    return rgba;
  };

  if (!isInterlaced) {
    const spec = passSpecs[0];
    const unfiltered = unfilterPass(0, spec.ph, spec.stride);
    if (!unfiltered) return null;
    return { width, height, rgba: passToRgba(unfiltered, spec.pw, spec.ph, spec.stride) };
  }

  const outRgba = new Uint8Array(width * height * 4);
  let srcOffset = 0;
  for (const spec of passSpecs) {
    const unfiltered = unfilterPass(srcOffset, spec.ph, spec.stride);
    if (!unfiltered) return null;
    srcOffset += (spec.stride + 1) * spec.ph;
    const passRgba = passToRgba(unfiltered, spec.pw, spec.ph, spec.stride);
    for (let py = 0; py < spec.ph; py++) {
      const dy = spec.y0 + py * spec.dy;
      for (let px = 0; px < spec.pw; px++) {
        const dx = spec.x0 + px * spec.dx;
        const sIdx = (py * spec.pw + px) * 4;
        const dIdx = (dy * width + dx) * 4;
        outRgba[dIdx] = passRgba[sIdx];
        outRgba[dIdx + 1] = passRgba[sIdx + 1];
        outRgba[dIdx + 2] = passRgba[sIdx + 2];
        outRgba[dIdx + 3] = passRgba[sIdx + 3];
      }
    }
  }

  return { width, height, rgba: outRgba };
}

export function decodeImageToRgbaSync(bytes: Uint8Array): DecodedRgbaImage | null {
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return decodePngToRgbaSync(bytes);
  }
  return decodeTgaToRgba(bytes);
}

/**
 * Decode PNG/TGA bytes to RGBA. Keep the pure-JS sync decoder as the primary path;
 * Canvas (createImageBitmap + OffscreenCanvas) is fallback-only and must not be promoted
 * to primary because color management / premultiplied alpha can corrupt PBR data maps.
 */
export async function decodeImageToRgba(
  bytes: Uint8Array,
  maxDim = MAX_IMAGE_DIMENSION
): Promise<DecodedRgbaImage | null> {
  const sync = decodeImageToRgbaSync(bytes);
  if (sync) {
    return sync.width <= maxDim && sync.height <= maxDim && sync.width * sync.height <= MAX_IMAGE_PIXELS
      ? sync
      : null;
  }

  if (isValidPngHeader(bytes)) {
    const dims = getPngDimensions(bytes);
    if (!dims || dims.width > maxDim || dims.height > maxDim || dims.width * dims.height > MAX_IMAGE_PIXELS) {
      return null;
    }
  }

  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    return null;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(new Blob([bytes as any], { type: 'image/png' }));
    if (
      bitmap.width <= 0 ||
      bitmap.height <= 0 ||
      bitmap.width > maxDim ||
      bitmap.height > maxDim ||
      bitmap.width * bitmap.height > MAX_IMAGE_PIXELS
    ) {
      return null;
    }
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const imgData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return {
      width: bitmap.width,
      height: bitmap.height,
      rgba: new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength),
    };
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
