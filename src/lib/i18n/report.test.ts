import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from './config';
import { getReportStrings } from './report';

describe('report text', () => {
  const english = getReportStrings('en');
  const tokens = (value: string) => value.match(/\{\w+\}/g)?.sort() ?? [];
  it.each(SUPPORTED_LANGUAGES)('discloses transport and keeps placeholders in %s', lang => {
    const text = getReportStrings(lang);
    expect(Object.keys(text).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english) as (keyof typeof english)[]) {
      expect(text[key].trim(), key).not.toBe('');
      expect(tokens(text[key]), key).toEqual(tokens(english[key]));
    }
    expect(text.quickTransportNote).toContain('Formspree');
    expect(text.termsBugReportBody).toContain('Formspree');
    if (lang !== 'en') {
      for (const key of ['testOnly', 'ackUnconfirmedBody', 'submitAnonymous', 'creditPolicy'] as const) {
        expect(text[key], key).not.toEqual(english[key]);
      }
    }
  });
});
