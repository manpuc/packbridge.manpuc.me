import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../lib/i18n/config';
import { getReportStrings } from '../lib/i18n/report';
import { ReportPrivacy, ReportRecovery } from './ReportFeedback';

describe('report disclosure and recovery', () => {
  it.each(SUPPORTED_LANGUAGES)('keeps transport details and both policy links together in %s', lang => {
    const s = getReportStrings(lang);
    const details = renderToStaticMarkup(<ReportPrivacy lang={lang} />);
    expect(s.quickLead).not.toMatch(/Formspree|HTTP|\bIP\b/);
    expect(details).toContain('Formspree');
    expect(details).toContain('IP');
    expect(details).toContain('HTTP');
    expect(details).toContain(`href="/${lang}/terms#bug-report-privacy"`);
    expect(details).toContain('href="https://formspree.io/legal/privacy-policy/"');
  });

  const s = getReportStrings('ja');
  it.each([
    ['ack_unconfirmed', s.ackUnconfirmedTitle],
    ['unknown', s.unknownTitle],
    ['rejected', s.rejectedTitle],
  ] as const)('puts copy and save before explicit retry for %s', (state, title) => {
    const retry = vi.fn();
    const html = renderToStaticMarkup(
      <ReportRecovery s={s} state={state} retryAfterSec={30} feedback={null}
        onCopy={vi.fn()} onSave={vi.fn()} onRetry={retry} />
    );
    expect(html).toContain(title);
    expect(html).not.toMatch(/report-pill-primary|type="submit"|autofocus/i);
    expect(html.match(/type="button"/g)).toHaveLength(3);
    const buttons = [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m => m[1]);
    expect(buttons).toEqual([s.copyReport, s.downloadReport, state === 'rejected' ? s.retrySubmit : s.resendAnyway]);
    expect(html.includes('disabled=""')).toBe(state === 'rejected');
    expect(html).toContain(state === 'rejected' ? '30' : '重複');
    const bodyId = html.match(/<p id="([^"]+)" class="report-status-body">/)?.[1];
    expect(bodyId).toBeTruthy();
    expect(html).toContain('aria-describedby="' + bodyId + '"');
    expect(retry).not.toHaveBeenCalled();
  });
});
