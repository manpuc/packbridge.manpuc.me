import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from '../../src/lib/pack/convert-core';
import { decodePngToRgbaSync, encodeRgbaToPngSync } from '../../src/lib/pack/processors/image';
import { rigFor, roles } from './rig.mjs';
import { marker } from './marker.mjs';
import { compare, render, views } from './render.mjs';

describe('static visual controls', () => {
  for (const role of Object.keys(roles)) it(role + ' uses two bounded, distinct generation contracts', () => {
    const source = rigFor(role, false), target = rigFor(role, true);
    expect(source.faces).not.toEqual(target.faces);
    for (const rig of [source, target]) {
      expect(rig.faces.every(f => f.x >= 0 && f.y >= 0 && f.x + f.w <= rig.width && f.y + f.h <= rig.height)).toBe(true);
      const image = marker(rig, 1);
      for (const view of Object.keys(views)) {
        const frame = render(rig, image, view);
        let painted = 0, clipped = false;
        for (let i = 0; i < frame.width * frame.height; i++) {
          if (!frame.rgba[4 * i + 3]) continue;
          painted++;
          const x = i % frame.width, y = Math.floor(i / frame.width);
          if (!x || !y || x === frame.width - 1 || y === frame.height - 1) clipped = true;
        }
        expect(painted).toBeGreaterThan(500);
        expect(clipped, view).toBe(false);
      }
    }
  });

  it('rejects missing output and catches an intentional one-texel UV shift at unchanged dimensions', () => {
    const rig = rigFor('bed', true), expected = marker(rig, 1);
    expect(compare(rig, expected, undefined).status).toBe('missing');
    const broken = marker(rig, 1);
    for (let y = 28; y < 44; y++) {
      const start = (64 * y + 6) * 4;
      broken.rgba.copyWithin(start, start + 4, start + 64);
    }
    expect(compare(rig, expected, broken)).toMatchObject({ status: 'mismatch', size: true });
    const expectedFrame = render(rig, expected, 'top').rgba;
    expect(render(rig, broken, 'top').rgba.some((c, i) => c !== expectedFrame[i])).toBe(true);
  });

  it('detects transparent samples even when they are hidden from the top view', () => {
    const rig = rigFor('bed', true), expected = marker(rig, 1), broken = marker(rig, 1);
    broken.rgba[(50 + 3) * 4 + 3] = 0;
    expect(compare(rig, expected, broken)).toMatchObject({ samples: 1816, different: 1, holes: 1 });
    const top = render(rig, expected, 'top');
    expect(render(rig, broken, 'top').rgba.every((c, i) => c === top.rgba[i])).toBe(true);
  });

  for (const role of ['bed', 'magma']) it(role + ' samples a converted ZIP at 3x, including non-visible faces', async () => {
    const bed = role === 'bed', src = rigFor(role, false), dst = rigFor(role, true);
    const image = marker(src, 3), expected = marker(dst, 3);
    const pack = zipSync({
      ...bed
        ? { 'manifest.json': strToU8(JSON.stringify({ header: { min_engine_version: [1, 26, 70] },
          format_version: 2, modules: [{ type: 'resources' }] })) }
        : { 'pack.mcmeta': strToU8(JSON.stringify({ pack: { min_format: [104, 0], max_format: [104, 0] } })) },
      [src.path]: encodeRgbaToPngSync(image.width, image.height, image.rgba),
    });
    const { buffer, report } = await convertBuffer(pack.slice().buffer, 'markers.zip', {
      direction: bed ? 'bedrock-to-java' : 'java-to-java', javaVersionId: '1.12.2',
      ...bed ? { sourceBedrockVersionId: '1.26.70' } : { sourceJavaVersionId: '26.4.0' },
      enableGuiConversion: false, enableAudioReencode: false, enableModelConversion: !bed,
    });
    expect(report.details.find(d => d.filename === src.path)?.status).toBe('converted');
    const result = decodePngToRgbaSync(unzipSync(new Uint8Array(buffer))[dst.path]);
    expect(compare(dst, expected, result)).toMatchObject({
      status: 'marker-match', samples: (bed ? 1816 : 1376) * 9, different: 0, holes: 0,
    });
    expect(compare(dst, expected, image).status).toBe('mismatch');
  });
});
