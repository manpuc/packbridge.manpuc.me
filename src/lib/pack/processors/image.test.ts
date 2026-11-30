import { describe, it, expect } from 'vitest';
import { zlibSync } from 'fflate';
import { decodePngToRgbaSync } from './image';

function makePng(chunks: Array<{ type: string; data: Uint8Array }>): Uint8Array {
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const built = chunks.map(({ type, data }) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    return out;
  });
  const total = sig.length + built.reduce((s, c) => s + c.length, 0);
  const res = new Uint8Array(total);
  res.set(sig, 0);
  let off = sig.length;
  for (const c of built) {
    res.set(c, off);
    off += c.length;
  }
  return res;
}

describe('image codec (PNG decoder)', () => {
  it('decodes 8-bit and 4-bit indexed palette PNGs with PLTE and tRNS', () => {
    const plte = new Uint8Array([255, 0, 0, 0, 255, 0]);
    const trns = new Uint8Array([128, 255]);

    const ihdr8 = new Uint8Array([0, 0, 0, 2, 0, 0, 0, 1, 8, 3, 0, 0, 0]);
    const idat8 = zlibSync(new Uint8Array([0, 0, 1]));
    const png8 = makePng([
      { type: 'IHDR', data: ihdr8 },
      { type: 'PLTE', data: plte },
      { type: 'tRNS', data: trns },
      { type: 'IDAT', data: idat8 },
      { type: 'IEND', data: new Uint8Array(0) },
    ]);
    expect(Array.from(decodePngToRgbaSync(png8)!.rgba)).toEqual([
      255, 0, 0, 128,
      0, 255, 0, 255,
    ]);

    const ihdr4 = new Uint8Array([0, 0, 0, 2, 0, 0, 0, 1, 4, 3, 0, 0, 0]);
    const idat4 = zlibSync(new Uint8Array([0, 0x01]));
    const png4 = makePng([
      { type: 'IHDR', data: ihdr4 },
      { type: 'PLTE', data: plte },
      { type: 'tRNS', data: trns },
      { type: 'IDAT', data: idat4 },
      { type: 'IEND', data: new Uint8Array(0) },
    ]);
    expect(Array.from(decodePngToRgbaSync(png4)!.rgba)).toEqual([
      255, 0, 0, 128,
      0, 255, 0, 255,
    ]);
  });

  it('decodes 16-bit RGBA PNGs and multi-IDAT chunks identically to single-IDAT (#4, #6)', () => {
    const ihdr16 = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 16, 6, 0, 0, 0]);
    const raw16 = new Uint8Array([0, 0x12, 0x00, 0x34, 0x00, 0x56, 0x00, 0x78, 0x00]);
    const compressed = zlibSync(raw16);
    const mid = Math.floor(compressed.length / 2);

    const singleIdat = makePng([
      { type: 'IHDR', data: ihdr16 },
      { type: 'IDAT', data: compressed },
      { type: 'IEND', data: new Uint8Array(0) },
    ]);
    const multiIdat = makePng([
      { type: 'IHDR', data: ihdr16 },
      { type: 'IDAT', data: compressed.subarray(0, mid) },
      { type: 'IDAT', data: compressed.subarray(mid) },
      { type: 'IEND', data: new Uint8Array(0) },
    ]);

    expect(Array.from(decodePngToRgbaSync(singleIdat)!.rgba)).toEqual([0x12, 0x34, 0x56, 0x78]);
    expect(Array.from(decodePngToRgbaSync(multiIdat)!.rgba)).toEqual([0x12, 0x34, 0x56, 0x78]);
  });
});
