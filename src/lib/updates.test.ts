import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { changelog, getReleases } from './i18n/changelog';
import { SUPPORTED_LANGUAGES } from './i18n/config';
import { APP_VERSION } from './i18n/report';
import { claimUpdate, LAST_SEEN_KEY, reserveFallbackUpdate } from './updates';

function storage(previous: string | null, count: string | null = null) {
  const data = new Map([[LAST_SEEN_KEY, previous], ['pb_anon_conversion_count', count]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe('update notice', () => {
  it('records the first visit silently and claims only one notice across tabs and reloads', () => {
    const local = storage(null);
    expect(claimUpdate(local, '1.6.9')).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.9');
    expect(claimUpdate(local, '1.6.10')).toBe(true);
    expect(claimUpdate(local, '1.6.10')).toBe(false);
    expect(claimUpdate(local, '1.6.9')).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
    expect(claimUpdate(local, '1.6.10')).toBe(false);
    expect(claimUpdate(local, '1.7.0')).toBe(true);
    expect(claimUpdate(local, '2.0.0')).toBe(true);
  });

  it('skips intermediate releases and does not re-announce after a rollback', () => {
    const local = storage('1.1.0');
    expect(claimUpdate(local, '1.10.0')).toBe(true);
    expect(claimUpdate(local, '1.9.99')).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe('1.10.0');
  });

  it('migrates only an existing successful conversion after the last untracked release', () => {
    const first = storage(null, '2');
    expect(claimUpdate(first, '1.6.10', '2')).toBe(false);
    expect(first.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
    const local = storage(null, '2');
    expect(claimUpdate(local, '1.7.0', '2')).toBe(true);
    expect(claimUpdate(local, '1.7.0', '2')).toBe(false);
    expect(local.getItem('pb_anon_conversion_count')).toBe('2');
    for (const count of [null, '0', '-1', '2oops', ' 1', '01', '1.5', '9'.repeat(40)]) {
      expect(claimUpdate(storage(null, count), '1.7.0', count)).toBe(false);
    }
  });

  it('ignores a first conversion completed while waiting for another tab', () => {
    const local = storage(null);
    const before = local.getItem('pb_anon_conversion_count');
    local.setItem('pb_anon_conversion_count', '1');
    expect(claimUpdate(local, '1.7.0', before)).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe('1.7.0');
  });

  it.each(['', '1.6', 'v1.6.9', '1.6.9\n', '1.6.9.1', '1.06.9', '1.-1.0', '1.6.9-beta', '1.2.9007199254740992', '{}'])(
    'does not notify for an invalid saved or running version %j', value => {
      const broken = storage(value, '2');
      expect(claimUpdate(broken, '1.7.0', '2')).toBe(false);
      expect(broken.getItem(LAST_SEEN_KEY)).toBe('1.7.0');
      const valid = storage('1.6.10');
      expect(claimUpdate(valid, value)).toBe(false);
      expect(valid.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
    }
  );

  it('serializes stale tabs without Web Locks and waits for the transaction to commit', async () => {
    const read = { result: undefined as string | undefined, onsuccess: () => {} };
    const put = vi.fn();
    const tx = { objectStore: () => ({ get: () => read, put }), oncomplete: () => {}, onabort: () => {} };
    const db = { transaction: vi.fn(() => tx), close: vi.fn() };
    const open = { result: db, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', { open: () => open });
    try {
      // Each transaction sees the preceding commit, but each tab reads a stale 1.6.10.
      const tabs = [
        ['1.7.0', 'departed'], ['1.7.0', 'abort'], ['1.7.0', 'win'],
        ['1.7.0', 'duplicate'], ['1.6.11', 'rollback'], ['1.8.0', 'win'],
      ] as const;
      for (const [current, outcome] of tabs) {
        const expected = outcome === 'win';
        const local = storage('1.6.10');
        const done = vi.fn();
        const pending = reserveFallbackUpdate(current, () => outcome !== 'departed')
          .then(won => won && claimUpdate(local, current)).then(done);
        open.onsuccess();
        read.onsuccess();
        await Promise.resolve();
        expect(done).not.toHaveBeenCalled();
        expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
        expect(put).toHaveBeenCalledTimes(expected || outcome === 'abort' ? 1 : 0);
        if (expected) read.result = put.mock.calls[0][0];
        put.mockClear();
        if (outcome === 'abort') tx.onabort();
        else tx.oncomplete();
        await pending;
        expect(done).toHaveBeenCalledWith(expected);
        expect(local.getItem(LAST_SEEN_KEY)).toBe(expected ? current : '1.6.10');
      }
      expect(db.transaction).toHaveBeenCalledWith(expect.any(String), 'readwrite');
      expect(db.close).toHaveBeenCalledTimes(tabs.length);
      expect(read.result).toBe('1.8.0');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stays silent if storage fails or silently discards the write', () => {
    const denied = () => { throw new Error('storage unavailable'); };
    expect(claimUpdate({ ...storage(null), getItem: denied }, '1.7.0')).toBe(false);
    expect(claimUpdate({ ...storage('1.6.10'), setItem: denied }, '1.7.0')).toBe(false);
    expect(claimUpdate({ ...storage('1.6.10'), setItem: () => {} }, '1.7.0')).toBe(false);
  });
});

describe('public release notes', () => {
  const history = readFileSync(new URL('../../VERSION.md', import.meta.url), 'utf8');
  const versions = Array.from(history.matchAll(/^## v(\d+\.\d+\.\d+)/gm), match => match[1]);
  it.each(SUPPORTED_LANGUAGES)('covers the published versions in %s and gates drafts on the app version', lang => {
    const published = getReleases(lang, '1.6.10');
    expect(published.map(entry => entry.version)).toEqual(versions.slice(versions.indexOf('1.6.10')));
    expect(getReleases(lang, '1.6.9')[0].version).toBe('1.6.9');
    expect(versions[0]).toBe(APP_VERSION);
    expect(getReleases(lang, APP_VERSION).map(entry => entry.version)).toEqual(versions);
    const next = getReleases(lang, '1.7.0');
    expect(next[0].version).toBe('1.7.0');
    expect(next.slice(1)).toEqual(published);
    expect(getReleases(lang, '1.7.0-beta')).toEqual(published);
    expect(Object.values(changelog[lang]).every(label => label.trim())).toBe(true);
    expect(next.every(({ notes }) => notes.length && notes.every(text => text.trim()))).toBe(true);
  });
});
