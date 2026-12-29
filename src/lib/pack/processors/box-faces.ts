export type Point = readonly [number, number];
export type Face = readonly [number, number, number, number];

// Standard unmirrored box net, in top/bottom/side/front/side/back order.
export function boxFaces([u, v]: Point, w: number, h: number, d: number): Face[] {
  return [
    [u + d, v, w, d], [u + d + w, v, w, d],
    [u, v + d, d, h], [u + d, v + d, w, h],
    [u + d + w, v + d, d, h], [u + 2 * d + w, v + d, w, h],
  ];
}
