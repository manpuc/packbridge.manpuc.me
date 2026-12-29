import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from './config';
import { formatPackMetrics, getLargePackStrings } from './large-pack';

describe('large pack warnings', () => {
  it.each(SUPPORTED_LANGUAGES)('has all limit reasons and makes no mode promises in %s', lang => {
    const s = getLargePackStrings(lang);
    expect(s.rejectSteps).toHaveLength(3);
    expect(s.reasons.too_many_entries).toContain('{limit}');
    expect(s.reasons.too_many_files).toContain('{limit}');
    for (const line of [...Object.values(s.reasons), ...s.rejectSteps, s.btnContinue, s.pcHint]) {
      expect(line.trim()).not.toBe('');
    }
    expect(JSON.stringify(s)).not.toMatch(/BETA/i);
    expect(formatPackMetrics({ entryCount: 25001, archiveSizeBytes: 1024, expandedSizeBytes: 0 }, lang))
      .not.toContain('{');
  });

  it('labels ZIP entries including folders separately from actual files', () => {
    expect(formatPackMetrics({ entryCount: 25001, archiveSizeBytes: 72.5 * 1024 ** 2, expandedSizeBytes: 1024 ** 2 }, 'ja'))
      .toBe('25,001 項目 · 圧縮 72.5 MiB · 展開後 1.0 MiB');
  });
});
