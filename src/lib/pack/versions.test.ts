import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEDROCK_VERSION_ID,
  DEFAULT_JAVA_VERSION_ID,
  extractMinPackFormat,
  extractPackFormat,
  getBedrockVersionByEngineVersion,
  getJavaVersionByPackFormat,
  resolveTargetVersionAfterDetect,
} from './versions';

describe('version detection helpers', () => {
  it('defaults Bedrock to 1.26.70 while keeping 1.26.71 detectable', () => {
    expect(DEFAULT_JAVA_VERSION_ID).toBe('26.4.0');
    expect(DEFAULT_BEDROCK_VERSION_ID).toBe('1.26.70');
    expect(getBedrockVersionByEngineVersion([1, 26, 70])).toBe('1.26.70');
    expect(getBedrockVersionByEngineVersion([1, 26, 71])).toBe('1.26.71');
  });

  it('preserves manual target version selection for same-edition conversions', () => {
    expect(resolveTargetVersionAfterDetect('java-to-java', 'java', '26.3.0', '1.21.4', true)).toBe('1.21.4');
    expect(resolveTargetVersionAfterDetect('java-to-java', 'java', '26.3.0', '1.21.4', false)).toBe(DEFAULT_JAVA_VERSION_ID);
    expect(resolveTargetVersionAfterDetect('bedrock-to-bedrock', 'bedrock', '1.26.60', '1.21.50', true)).toBe('1.21.50');
    expect(resolveTargetVersionAfterDetect('bedrock-to-bedrock', 'bedrock', '1.26.60', '1.21.50', false)).toBe(DEFAULT_BEDROCK_VERSION_ID);
    expect(resolveTargetVersionAfterDetect('java-to-bedrock', 'java', '26.3.0', '26.4.0', true)).toBe('26.3.0');
    expect(resolveTargetVersionAfterDetect('bedrock-to-java', 'bedrock', '1.26.60', '1.26.70', true)).toBe('1.26.60');
  });

  it('retains a same-edition target preset until the user picks a different target', () => {
    expect(resolveTargetVersionAfterDetect('java-to-java', 'java', '26.3.0', '1.14.0', false, '1.14.0')).toBe('1.14.0');
    expect(resolveTargetVersionAfterDetect('bedrock-to-bedrock', 'bedrock', '1.20.40', '1.20.80', false, '1.20.80')).toBe('1.20.80');
    expect(resolveTargetVersionAfterDetect('bedrock-to-bedrock', 'bedrock', '1.20.40', '1.21.0', true, '1.20.80')).toBe('1.21.0');
  });

  it('getJavaVersionByPackFormat resolves exact, intermediate, above-max, and below-min formats', () => {
    expect(getJavaVersionByPackFormat(1)).toBe('1.8.0');
    expect(getJavaVersionByPackFormat(46)).toBe('1.21.4');
    expect(getJavaVersionByPackFormat(97)).toBe('26.3.0');
    expect(getJavaVersionByPackFormat(103)).toBe('26.3.0');
    expect(getJavaVersionByPackFormat(104)).toBe('26.4.0');

    expect(getJavaVersionByPackFormat(50)).toBe('1.21.4');
    expect(getJavaVersionByPackFormat(70)).toBe('1.21.9');
    expect(getJavaVersionByPackFormat(120)).toBe('26.4.0');

    expect(getJavaVersionByPackFormat(0)).toBeNull();
    expect(getJavaVersionByPackFormat(-1)).toBeNull();
  });

  it('getBedrockVersionByEngineVersion matches, rounds down, and rejects invalid/old vectors', () => {
    expect(getBedrockVersionByEngineVersion([1, 21, 50])).toBe('1.21.50');
    expect(getBedrockVersionByEngineVersion([1, 21, 70])).toBe('1.21.50');
    expect(getBedrockVersionByEngineVersion([1, 26, 60])).toBe('1.26.60');
    expect(getBedrockVersionByEngineVersion([1, 26, 70])).toBe('1.26.70');
    expect(getBedrockVersionByEngineVersion([1, 26, 71])).toBe('1.26.71');
    expect(getBedrockVersionByEngineVersion([2, 0, 0])).toBe('1.26.71');

    expect(getBedrockVersionByEngineVersion([1, 11, 0])).toBeNull();
    expect(getBedrockVersionByEngineVersion([1, 21])).toBeNull();
    expect(getBedrockVersionByEngineVersion([1, 21, Number.NaN])).toBeNull();
    expect(getBedrockVersionByEngineVersion([1, Number.POSITIVE_INFINITY, 0])).toBeNull();
  });

  it('extractPackFormat and extractMinPackFormat support supported_formats and 26.x format tuples', () => {
    expect(extractPackFormat(null)).toBeNull();
    expect(extractPackFormat(undefined)).toBeNull();
    expect(extractMinPackFormat(null)).toBeNull();

    expect(extractPackFormat({ pack_format: 15, supported_formats: { min_inclusive: 15, max_inclusive: 34 } })).toBe(34);
    expect(extractMinPackFormat({ pack_format: 22, supported_formats: { min_inclusive: 15, max_inclusive: 34 } })).toBe(15);

    expect(extractPackFormat({ supported_formats: [18, 46] })).toBe(46);
    expect(extractMinPackFormat({ pack_format: 22, supported_formats: [18, 46] })).toBe(18);

    expect(extractPackFormat({ min_format: [69, 0] })).toBe(69);
    expect(extractPackFormat({ min_format: [69, 0], max_format: [97, 1], pack_format: 84 })).toBe(97);
    expect(extractMinPackFormat({ min_format: [69, 0], max_format: [97, 1], pack_format: 84 })).toBe(69);
    expect(extractPackFormat({ min_format: [97, 0], max_format: [104, 0], pack_format: 97 })).toBe(104);
    expect(extractMinPackFormat({ min_format: [97, 0], max_format: [104, 0], pack_format: 97 })).toBe(97);
  });
});
