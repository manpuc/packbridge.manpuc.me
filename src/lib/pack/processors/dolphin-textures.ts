import { type DecodedRgbaImage, encodeRgbaToPngSync } from './image';

// Adult only. The two 64x64 images use different box nets. Coordinates
// are in model texels; signed axes describe Java -> Bedrock, even in reverse.
export function alignDolphin({ width, height, rgba }: DecodedRgbaImage, toBedrock: boolean, normal: boolean) {
  const scale = width / 64;
  const result = new Uint8Array(rgba.length);
  if (normal) {
    for (let i = 0; i < result.length; i += 4) {
      result[i] = result[i + 1] = 128;
      result[i + 2] = result[i + 3] = 255;
    }
  }
  const X = 1, Y = 2;
  function face(jx: number, jy: number, bx: number, by: number, w: number, h: number,
                u = X, v = Y, rightX?: number, tipFirst = false) {
    const swap = Math.abs(u) === Y;
    const cols = (swap ? h : w) * scale;
    const rows = (swap ? w : h) * scale;
    const paired = rightX !== undefined;
    // Java shares a 7-unit flipper. Bedrock has two mirrored 8-unit
    // flippers. Anchor the roots and repeat only the tip texel on export.
    const extra = paired && cols === 7 * scale ? scale : 0;
    const start = tipFirst ? extra : 0;
    function put(j: number, b: number, mirror: boolean) {
      const src = toBedrock ? j : b, dst = toBedrock ? b : j;
      let r = rgba[src], g = rgba[src + 1];
      if (normal) {
        if (swap && toBedrock) [r, g] = [g, r];
        if ((u < 0) !== mirror) r = 255 - r;
        if (v < 0) g = 255 - g;
        if (swap && !toBedrock) [r, g] = [g, r];
      }
      result[dst] = r;
      result[dst + 1] = g;
      result[dst + 2] = rgba[src + 2];
      result[dst + 3] = rgba[src + 3];
    }
    for (let y = 0; y < h * scale; y++) {
      for (let x = 0; x < w * scale; x++) {
        const col = swap ? y : x, row = swap ? x : y;
        const dx = start + (u < 0 ? cols - 1 - col : col);
        const dy = v < 0 ? rows - 1 - row : row;
        const j = ((jy * scale + y) * width + jx * scale + x) * 4;
        const b = ((by * scale + dy) * width + bx * scale + dx) * 4;
        put(j, b, false);
        if (!toBedrock || rightX === undefined) continue;
        const right = (((by + 6) * scale + dy) * width + rightX * scale + cols + extra - 1 - dx) * 4;
        put(j, right, true);
        if (extra && (start ? dx < 2 * scale : dx >= cols - scale)) {
          const step = (start ? -scale : scale) * 4;
          put(j, b + step, false);
          put(j, right - step, true);
        }
      }
    }
  }
  // Top and bottom strip, then all four sides of each unrotated box.
  face(6, 0, 6, 0, 16, 6);
  face(0, 6, 0, 6, 28, 7);
  face(4, 13, 4, 13, 4, 4);
  face(0, 17, 0, 17, 12, 2);
  face(35, 0, 13, 13, 16, 13);
  face(22, 13, 0, 26, 42, 7);
  face(11, 19, 11, 33, 8, 11);
  face(0, 30, 0, 44, 30, 5);
  face(25, 20, 6, 49, 20, 6);
  face(19, 26, 0, 55, 32, 1);
  // Dorsal fin. The quarter-turn sends front to bottom and back to top.
  face(56, 0, 33, 4, 1, 5);
  face(57, 0, 38, 4, 1, 5, -X, Y);
  face(51, 5, 29, 4, 5, 4, -Y, X);
  face(56, 5, 34, 0, 1, 4, X, -Y);
  face(57, 5, 34, 4, 5, 4, Y, -X);
  face(62, 5, 33, 0, 1, 4, -X, -Y);
  // Both Bedrock flippers use the same Java sheet. Import the left one.
  face(48, 27, 44, 0, 7, 4, -X, -Y, 44);
  face(56, 27, 52, 0, 7, 4, X, -Y, 52);
  face(55, 27, 40, 4, 1, 4, -Y, X, 52);
  face(55, 20, 44, 4, 1, 7, -Y, X, 44);
  face(63, 27, 52, 4, 1, 4, Y, -X, 40);
  face(56, 20, 56, 4, 1, 7, Y, X, 56, true);
  return encodeRgbaToPngSync(width, height, result);
}
