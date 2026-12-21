import { describe, expect, it } from 'vitest';
import {
  BEDROCK_VERSIONS,
  JAVA_VERSIONS,
  getBedrockVersionByEngineVersion,
  getJavaVersionByPackFormat,
} from '../src/lib/pack/versions';
import {
  compareBedrockEngineTuple,
  isBedrockVersionAtLeast,
  selectFloorBedrockVersionIndex,
  selectFloorPackFormat,
} from './version-guard';

describe('version-guard pure numeric core (matching src/lib/pack/versions.ts)', () => {
  const javaFormatsDesc = JAVA_VERSIONS.map((v) => v.packFormat);
  const bedrockTuplesDesc = BEDROCK_VERSIONS.map((v) => v.minEngineVersion);

  it('matches getJavaVersionByPackFormat on boundary and existing versions', () => {
    const cases: Array<[number, string | null, number]> = [
      [120, '26.4.0', 104],
      [104, '26.4.0', 104],
      [103, '26.3.0', 97],
      [97, '26.3.0', 97],
      [88, '26.2.0', 88],
      [84, '26.1.0', 84],
      [75, '1.21.11', 75],
      [70, '1.21.9', 69],
      [50, '1.21.4', 46],
      [46, '1.21.4', 46],
      [34, '1.21.0', 34],
      [15, '1.20.0', 15],
      [8, '1.18.2', 8],
      [4, '1.14.0', 4],
      [1, '1.8.0', 1],
      [0, null, -1],
      [-1, null, -1],
    ];

    for (const [format, expectedId, expectedFloor] of cases) {
      expect(getJavaVersionByPackFormat(format)).toBe(expectedId);
      const selectedFormat = selectFloorPackFormat(javaFormatsDesc, format);
      expect(selectedFormat).toBe(expectedFloor);
      if (expectedId === null) {
        expect(selectedFormat).toBe(-1);
      } else {
        expect(selectedFormat).toBeLessThanOrEqual(format);
        expect(JAVA_VERSIONS.find((v) => v.packFormat === selectedFormat)?.id).toBe(expectedId);
      }
    }
  });

  it('matches getBedrockVersionByEngineVersion on 1.26.70/1.26.71 boundaries and regressions', () => {
    const cases: Array<[[number, number, number], string | null]> = [
      [[2, 0, 0], '1.26.71'],
      [[1, 26, 71], '1.26.71'],
      [[1, 26, 70], '1.26.70'],
      [[1, 26, 69], '1.26.60'],
      [[1, 26, 60], '1.26.60'],
      [[1, 26, 50], '1.26.50'],
      [[1, 21, 70], '1.21.50'],
      [[1, 21, 50], '1.21.50'],
      [[1, 20, 80], '1.20.80'],
      [[1, 12, 0], '1.12.0'],
      [[1, 11, 99], null],
      [[1, 11, 0], null],
      [[0, 99, 99], null],
    ];

    for (const [vec, expectedId] of cases) {
      expect(getBedrockVersionByEngineVersion(vec)).toBe(expectedId);
      const idx = selectFloorBedrockVersionIndex(bedrockTuplesDesc, vec[0], vec[1], vec[2]);
      const guardId = idx === -1 ? null : BEDROCK_VERSIONS[idx].id;
      expect(guardId).toBe(expectedId);
    }
  });

  it('satisfies comparison ordering laws for Bedrock engine tuples', () => {
    expect(compareBedrockEngineTuple(1, 26, 71, 1, 26, 70)).toBe(1);
    expect(compareBedrockEngineTuple(1, 26, 70, 1, 26, 71)).toBe(-1);
    expect(compareBedrockEngineTuple(1, 26, 70, 1, 26, 70)).toBe(0);
    expect(isBedrockVersionAtLeast(1, 26, 71, 1, 26, 70)).toBe(true);
    expect(isBedrockVersionAtLeast(1, 26, 70, 1, 26, 70)).toBe(true);
    expect(isBedrockVersionAtLeast(1, 26, 69, 1, 26, 70)).toBe(false);
    expect(isBedrockVersionAtLeast(2, 0, 0, 1, 26, 71)).toBe(true);
  });
});
