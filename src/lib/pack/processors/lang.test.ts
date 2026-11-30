import { describe, expect, it } from 'vitest';
import { parseLangEntries } from './lang';

describe('parseLangEntries', () => {
  it('preserves ## inside values while stripping tab-prefixed inline comments and full-line comments', () => {
    const content = [
      '## Full-line comment',
      'key.inline=使い方 ## 補足',
      'key.tab_double=Apple\t## note',
      'key.tab_single=Apple\t#',
    ].join('\n');

    const entries = parseLangEntries(content, false);
    expect(entries.size).toBe(3);
    expect(entries.get('key.inline')).toBe('使い方 ## 補足');
    expect(entries.get('key.tab_double')).toBe('Apple');
    expect(entries.get('key.tab_single')).toBe('Apple');
  });
});
