import {
  MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS, convertTgaToPng, decodeImageToRgba, encodeRgbaToPngSync,
  getPngDimensions, hasCompletePngChunks, isValidPngHeader,
} from './image';

export function webImageFormat(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'JPEG';
  if (b[0] === 82 && b[1] === 73 && b[2] === 70 && b[3] === 70 &&
      b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80) return 'WebP';
}

// Check dimensions before the browser allocates a bitmap. Accept only 8-bit
// sequential/progressive JPEG and a single static VP8 or VP8L image.
function webDimensions(b: Uint8Array, format: 'JPEG' | 'WebP') {
  const data = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (format === 'JPEG') {
    if (b.at(-2) !== 0xff || b.at(-1) !== 0xd9) return;
    let size;
    for (let p = 2; p + 4 <= b.length && b[p] === 0xff;) {
      const tag = b[p + 1], length = data.getUint16(p + 2);
      if (length < 2 || p + 2 + length > b.length - 2) return;
      if (tag === 0xda) return length >= 8 ? size : undefined;
      if (tag === 0xc0 || tag === 0xc2) {
        if (size || length < 11 || b[p + 4] !== 8) return;
        size = { width: data.getUint16(p + 7), height: data.getUint16(p + 5) };
      } else if (tag < 0xe0 && tag !== 0xc4 && tag !== 0xdb && tag !== 0xdd) return;
      p += 2 + length;
    }
    return;
  }
  if (b.length < 25 || data.getUint32(4, true) + 8 !== b.length) return;
  const length = data.getUint32(16, true);
  if (20 + length + (length & 1) !== b.length) return;
  const tag = data.getUint32(12);
  if (tag === 0x5650384c && b[20] === 0x2f) { // VP8L
    const bits = data.getUint32(21, true);
    if (!(bits >>> 29)) return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!(bits & 0x10000000) };
  }
  if (tag === 0x56503820 && length >= 10 && b[23] === 0x9d && b[24] === 1 && b[25] === 0x2a) {
    return { width: data.getUint16(26, true) & 0x3fff, height: data.getUint16(28, true) & 0x3fff };
  }
}

// A round trip through a premultiplied canvas changes semi-transparent RGB.
// Use the decoder's native byte order for lossless WebP with alpha.
async function straightWebP(bytes: Uint8Array, width: number, height: number) {
  if (typeof ImageDecoder === 'undefined') return null;
  let decoder: ImageDecoder | undefined;
  let frame: VideoFrame | undefined;
  try {
    decoder = new ImageDecoder({ type: 'image/webp', data: bytes.slice(), colorSpaceConversion: 'none' });
    frame = (await decoder.decode()).image;
    if (frame.displayWidth !== width || frame.displayHeight !== height ||
        (frame.format !== 'RGBA' && frame.format !== 'BGRA')) return null;
    const rgba = new Uint8Array(width * height * 4);
    await frame.copyTo(rgba, { layout: [{ offset: 0, stride: width * 4 }] });
    if (frame.format === 'BGRA') {
      for (let p = 0; p < rgba.length; p += 4) [rgba[p], rgba[p + 2]] = [rgba[p + 2], rgba[p]];
    }
    return { width, height, rgba };
  } catch {
    return null;
  } finally {
    frame?.close();
    decoder?.close();
  }
}

// For opaque icons avoid both the JS pixel copy and a second canvas.
async function opaquePng(bytes: Uint8Array, width: number, height: number, format: 'JPEG' | 'WebP') {
  let bitmap: ImageBitmap | undefined;
  try {
    const type = format === 'JPEG' ? 'image/jpeg' : 'image/webp';
    bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    if (bitmap.width !== width || bitmap.height !== height) return;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const png = new Uint8Array(await blob.arrayBuffer());
    const dims = getPngDimensions(png);
    if (dims?.width === width && dims.height === height) return png;
  } catch {
    return;
  } finally {
    bitmap?.close();
  }
}

// Only the final, selected icon can take the browser decoder path. Never
// reinterpret a material, a mask or a PBR channel as ordinary sRGB artwork.
export async function convertPackIcon(bytes: Uint8Array): Promise<{ png: Uint8Array; reason?: string } | { png?: undefined; reason: string }> {
  const format = webImageFormat(bytes);
  if (!format && !isValidPngHeader(bytes)) {
    const png = convertTgaToPng(bytes);
    return png ? { png } : { reason: 'Invalid or unsupported pack icon format' };
  }
  const size = format ? webDimensions(bytes, format) : getPngDimensions(bytes);
  if (!size || !size.width || !size.height) return { reason: 'Invalid or unsupported pack icon header' };
  if (size.width > MAX_IMAGE_DIMENSION || size.height > MAX_IMAGE_DIMENSION || size.width * size.height > MAX_IMAGE_PIXELS) {
    return { reason: 'Pack icon exceeds the image size limit' };
  }
  if (!format) return hasCompletePngChunks(bytes) ? { png: bytes } : { reason: 'Damaged PNG pack icon' };
  const transparent = 'alpha' in size && size.alpha;
  let png;
  if (!transparent && typeof createImageBitmap !== 'undefined' && typeof OffscreenCanvas !== 'undefined' &&
      typeof OffscreenCanvas.prototype.convertToBlob === 'function') {
    png = await opaquePng(bytes, size.width, size.height, format);
  } else {
    const image = transparent ? await straightWebP(bytes, size.width, size.height) : await decodeImageToRgba(bytes);
    if (image && image.width === size.width && image.height === size.height) {
      png = encodeRgbaToPngSync(image.width, image.height, image.rgba);
    }
  }
  return png ? { png, reason: 'Pack icon contained ' + format + ' data. Converted to PNG' }
    : { reason: 'Could not safely decode ' + format + ' pack icon' };
}
