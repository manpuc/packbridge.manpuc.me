import { describe, expect, it } from 'vitest';
import {
  generateManifestContent,
  generateMcmetaContent,
  normalizeDescriptionText,
  parseJsonc,
} from './metadata';

describe('metadata helpers', () => {
  it('parseJsonc strips BOM, comments, and trailing commas while preserving strings', () => {
    const raw = `\uFEFF{
      // line comment
      "url": "https://example.com//not-a-comment /* still string */ , }",
      "quote": "escaped \\"quote\\", // keep", /* inline block */
      "arr": [1, 2, ],
    }`;
    const parsed = parseJsonc(raw) as Record<string, unknown>;
    expect(parsed.url).toBe('https://example.com//not-a-comment /* still string */ , }');
    expect(parsed.quote).toBe('escaped "quote", // keep');
    expect(parsed.arr).toEqual([1, 2]);

    expect(() => parseJsonc('{ invalid json')).toThrow();
  });

  it('normalizeDescriptionText flattens primitives, arrays, and JSON text components', () => {
    expect(normalizeDescriptionText('Simple')).toBe('Simple');
    expect(normalizeDescriptionText(42)).toBe('42');
    expect(normalizeDescriptionText(true)).toBe('true');
    expect(normalizeDescriptionText(null)).toBe('');
    expect(normalizeDescriptionText(undefined)).toBe('');
    expect(normalizeDescriptionText(['Hello ', { text: 'World', extra: ['!'] }])).toBe('Hello World!');
    expect(normalizeDescriptionText({ translate: 'pack.name', extra: [{ text: ' v2' }] })).toBe('pack.name v2');
  });

  it('generateManifestContent builds Bedrock format_version=2 manifests without duplicate credits', () => {
    const basic = JSON.parse(
      generateManifestContent('', '', 'uuid-header', 'uuid-module', [1, 21, 50], [])
    );
    expect(basic.format_version).toBe(2);
    expect(basic.header.name).toBe('Pack');
    expect(basic.header.uuid).toBe('uuid-header');
    expect(basic.header.min_engine_version).toEqual([1, 21, 50]);
    expect(basic.header.description).toContain('Converted by PackBridge (packbridge.manpuc.me)');
    expect(basic.modules[0].uuid).toBe('uuid-module');
    expect(basic.capabilities).toBeUndefined();

    const withCapsAndCredit = JSON.parse(
      generateManifestContent(
        'RTX Pack',
        'Already tagged (packbridge.manpuc.me)',
        'h-uuid',
        'm-uuid',
        [1, 26, 60],
        ['pbr']
      )
    );
    expect(withCapsAndCredit.capabilities).toEqual(['pbr']);
    expect(withCapsAndCredit.header.description.match(/packbridge\.manpuc\.me/g)).toHaveLength(1);
  });

  it('generateMcmetaContent handles min_format/max_format gating at pack_format 69 and 97', () => {
    const legacy = JSON.parse(generateMcmetaContent('Legacy', 46));
    expect(legacy.pack).toEqual({
      pack_format: 46,
      description: 'Legacy\nConverted with PackBridge (packbridge.manpuc.me)',
    });

    const fmt68 = JSON.parse(generateMcmetaContent('Fmt68', 68));
    expect(fmt68.pack.min_format).toBeUndefined();
    expect(fmt68.pack.max_format).toBeUndefined();

    const fmt69 = JSON.parse(generateMcmetaContent({ text: 'Fmt69', extra: ['!'] }, 69));
    expect(fmt69.pack.min_format).toBe(69);
    expect(fmt69.pack.max_format).toBe(69);
    expect(fmt69.pack.description).toBe('Fmt69!\nConverted with PackBridge (packbridge.manpuc.me)');

    const fmt97 = JSON.parse(generateMcmetaContent('Tagged packbridge.manpuc.me', 97));
    expect(fmt97.pack.min_format).toBe(97);
    expect(fmt97.pack.max_format).toEqual([97, 1]);
    expect(fmt97.pack.description.match(/packbridge\.manpuc\.me/g)).toHaveLength(1);
  });
});
