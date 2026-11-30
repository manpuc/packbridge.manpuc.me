/**
 * Converts Truevision TGA (TARGA) images (uncompressed & RLE, 15/16/24/32-bit true-color,
 * 8/16-bit grayscale, color-mapped) into PNG binary data using fflate zlib encoding.
 */

import { zlibSync } from 'fflate';

const MAX_TGA_DIMENSION = 8192;
const MAX_TGA_PIXELS = 4096 * 4096;

export interface DecodedTga {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export function decodeTgaToRgba(data: Uint8Array): DecodedTga | null {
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

  if (width <= 0 || height <= 0 || width > MAX_TGA_DIMENSION || height > MAX_TGA_DIMENSION) {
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
  if (totalPixels > MAX_TGA_PIXELS) return null;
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
  if (width <= 0 || height <= 0 || width > MAX_TGA_DIMENSION || height > MAX_TGA_DIMENSION || width * height > MAX_TGA_PIXELS) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (rgba.length < width * height * 4) {
    throw new Error(`RGBA buffer too small for ${width}x${height} PNG`);
  }
  const stride = width * 4;
  const rawScanlines = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    rawScanlines.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = zlibSync(rawScanlines, { level: 6 });

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // Bit depth 8
  ihdrData[9] = 6; // Color type 6 (RGBA)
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
  if (width <= 0 || height <= 0 || width > MAX_TGA_DIMENSION || height > MAX_TGA_DIMENSION || width * height > MAX_TGA_PIXELS) {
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
  if (width <= 0 || height <= 0 || width > MAX_TGA_DIMENSION || height > MAX_TGA_DIMENSION) {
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
  decodePngSync: (data: Uint8Array) => { width: number; height: number; rgba: Uint8Array } | null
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
      if (targetW > MAX_TGA_DIMENSION || targetH > MAX_TGA_DIMENSION || targetW * targetH > MAX_TGA_PIXELS) {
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
      if (targetW > MAX_TGA_DIMENSION || targetH > MAX_TGA_DIMENSION || targetW * targetH > MAX_TGA_PIXELS) {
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
    if (targetFrame > MAX_TGA_DIMENSION || targetH > MAX_TGA_DIMENSION || targetFrame * targetH > MAX_TGA_PIXELS) {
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
  if (targetW > MAX_TGA_DIMENSION || targetH > MAX_TGA_DIMENSION || targetW * targetH > MAX_TGA_PIXELS) {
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

