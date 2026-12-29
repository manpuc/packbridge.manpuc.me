import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from './config';
import { formatBytesCompact, formatPackMetrics, getLargePackStrings } from './large-pack';

describe('large-pack i18n and metrics formatting', () => {
  it.each(SUPPORTED_LANGUAGES)('provides complete non-empty strings for %s', (lang) => {
    const s = getLargePackStrings(lang);
    expect(s.warningTitle.trim()).not.toBe('');
    expect(s.btnContinueLargeMode.trim()).not.toBe('');
    expect(s.rejectTitle.trim()).not.toBe('');
    expect(s.rejectSteps).toHaveLength(3);
    for (const step of s.rejectSteps) {
      expect(step.trim()).not.toBe('');
    }
    expect(s.metricFiles).toContain('{count}');
    expect(s.metricArchive).toContain('{size}');
    expect(s.metricExpanded).toContain('{size}');
  });

  it('formats byte sizes and pack metrics cleanly without inventing values', () => {
    expect(formatBytesCompact(512 * 1024)).toBe('512 KB');
    expect(formatBytesCompact(84.2 * 1024 * 1024)).toBe('84.2 MB');
    expect(formatBytesCompact(260 * 1024 * 1024)).toBe('260 MB');
    expect(formatBytesCompact(1420 * 1024 * 1024)).toBe('1.4 GB');

    const ja = getLargePackStrings('ja');
    expect(formatPackMetrics(undefined, ja, 'ja')).toBeNull();
    expect(formatPackMetrics({}, ja, 'ja')).toBeNull();
    expect(
      formatPackMetrics(
        { fileCount: 12400, archiveSizeBytes: 84.2 * 1024 * 1024, expandedSizeBytes: 260 * 1024 * 1024 },
        ja,
        'ja'
      )
    ).toBe('約 12,400 ファイル · 圧縮 84.2 MB · 展開後 約 260 MB');
  });
});
