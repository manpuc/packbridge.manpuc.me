import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { changelog, getReleases } from './i18n/changelog';
import { SUPPORTED_LANGUAGES } from './i18n/config';
import { APP_VERSION } from './i18n/report';
import { claimReservedUpdate, claimUpdate, LAST_SEEN_KEY } from './updates';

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
    expect(claimUpdate(local, '1.6.10')).toBe(false);
    expect(claimUpdate(local, '1.6.10')).toBe(false);
    expect(claimUpdate(local, '1.6.9')).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
    expect(claimUpdate(local, '1.6.10')).toBe(false);
    expect(claimUpdate(local, '1.7.0')).toBe(true);
    expect(claimUpdate(local, '2.0.0')).toBe(true);
  });

  it.each([
    ['1.7.2', '1.7.3', false],
    ['1.7.2', '1.7.12', false],
    ['1.6.99', '1.7.3', true],
    ['1.9.42', '1.10.0', true],
    ['1.99.99', '2.0.0', true],
    ['9.9.9', '10.0.0', true],
  ] as const)('records %s → %s and announces only a new major or minor version', (previous, current, notify) => {
    const local = storage(previous);
    expect(claimUpdate(local, current)).toBe(notify);
    expect(claimUpdate(local, previous)).toBe(false);
    expect(claimUpdate(local, current)).toBe(false);
    expect(local.getItem(LAST_SEEN_KEY)).toBe(current);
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
    const patch = storage(null, '2');
    expect(claimUpdate(patch, '1.6.11', '2')).toBe(false);
    expect(patch.getItem(LAST_SEEN_KEY)).toBe('1.6.11');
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

  it('never reserves a malformed or development version in IndexedDB', async () => {
    const active = vi.fn(() => true);
    const claim = vi.fn(() => true);
    await expect(claimReservedUpdate('1.7.3-dev', active, claim)).resolves.toBe(false);
    expect(active).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });

  it('serializes stale tabs without Web Locks and waits for the transaction to commit', async () => {
    const read = { result: undefined as string | undefined, onsuccess: () => {} };
    const put = vi.fn();
    const tx = {
      objectStore: () => ({ get: () => read, put }),
      oncomplete: () => {}, onabort: () => {}, onerror: () => {},
    };
    const check = { result: '', onsuccess: () => {} };
    const db = { transaction: vi.fn(() => tx), close: vi.fn() };
    const open = { result: db, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', { open: () => open });
    try {
      // Each transaction sees the preceding commit, but each tab reads a stale 1.6.10.
      const tabs = [
        ['1.7.0', 'departed'], ['1.7.0', 'error'], ['1.7.0', 'abort'], ['1.7.0', 'hidden'],
        ['1.7.0', 'duplicate'], ['1.7.3', 'patch'], ['1.6.11', 'rollback'],
        ['1.7.4', 'superseded'], ['1.8.0', 'win'],
      ] as const;
      for (const [current, outcome] of tabs) {
        const expected = outcome === 'win' || outcome === 'hidden';
        let visible = outcome !== 'departed';
        const local = storage('1.6.10');
        const done = vi.fn();
        const write = vi.fn(() => claimUpdate(local, current));
        const pending = claimReservedUpdate(current, () => visible, write).then(done);
        db.transaction.mockClear().mockReturnValueOnce(tx)
          .mockReturnValueOnce({ ...tx, objectStore: () => ({ get: () => check, put }) });
        open.onsuccess();
        // Queue the recheck synchronously, before a delayed oncomplete lets another tab record first.
        expect(db.transaction).toHaveBeenCalledTimes(2);
        if (outcome === 'error') tx.onerror();
        read.onsuccess?.();
        if (outcome === 'hidden') visible = false; // The write is already queued.
        await Promise.resolve();
        expect(done).not.toHaveBeenCalled();
        expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
        const reserved = expected || outcome === 'patch' || outcome === 'superseded';
        expect(put).toHaveBeenCalledTimes(reserved || outcome === 'abort' ? 1 : 0);
        if (reserved) read.result = put.mock.calls[0][0];
        put.mockClear();
        if (outcome === 'abort' || outcome === 'error') {
          tx.onabort();
          tx.oncomplete(); // A late completion cannot turn a failed reservation into a win.
          await expect(pending).rejects.toThrow();
          expect(done).not.toHaveBeenCalled();
          expect(local.getItem(LAST_SEEN_KEY)).toBe('1.6.10');
          continue;
        }
        check.result = outcome === 'superseded' ? '1.7.5' : current;
        if (outcome === 'win') check.onsuccess();
        else tx.oncomplete();
        await Promise.resolve();
        expect(write).not.toHaveBeenCalled();
        if (outcome === 'win') tx.oncomplete();
        else check.onsuccess();
        await pending;
        expect(done).toHaveBeenCalledWith(expected);
        expect(local.getItem(LAST_SEEN_KEY)).toBe(expected || outcome === 'duplicate' || outcome === 'patch' ? current : '1.6.10');
      }
      expect(db.transaction).toHaveBeenCalledWith(expect.any(String), 'readwrite');
      expect(db.close).toHaveBeenCalledTimes(tabs.length);
      expect(read.result).toBe('1.8.0');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['blocked', 'error', 'upgrade'] as const)('abandons a failed open (%s) even if it resumes', async reason => {
    const abort = vi.fn();
    const db = { close: vi.fn(), transaction: vi.fn(), createObjectStore: vi.fn(() => { throw new Error(); }) };
    const open = {
      result: db, transaction: reason === 'upgrade' ? { abort } : null, onblocked: () => {}, onerror: () => {},
      onupgradeneeded: () => {}, onsuccess: () => {},
    };
    vi.stubGlobal('indexedDB', { open: () => open });
    try {
      const pending = claimReservedUpdate('1.7.0', () => true, () => true);
      if (reason === 'blocked') open.onblocked();
      if (reason === 'error') open.onerror();
      if (reason === 'upgrade') open.onupgradeneeded();
      // No need to wait for the blocking tab to close before releasing the page.
      await expect(Promise.race([pending, Promise.resolve('still waiting')])).rejects.toThrow();
      if (reason === 'blocked') {
        open.transaction = { abort };
        open.onupgradeneeded();
        expect(db.createObjectStore).not.toHaveBeenCalled();
      }
      expect(abort).toHaveBeenCalledTimes(reason === 'error' ? 0 : 1);
      open.onsuccess();
      expect(db.transaction).not.toHaveBeenCalled();
      expect(db.close).toHaveBeenCalledOnce();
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
    const [noticeUpdate, ...through172] = getReleases(lang, '1.7.3');
    expect(noticeUpdate.version).toBe('1.7.3');
    expect(noticeUpdate.notes).toHaveLength(2);
    expect(noticeUpdate.notes.every(note => note.trim())).toBe(true);
    expect(noticeUpdate.sections?.map(section => section.items)).toEqual([noticeUpdate.notes]);
    expect(through172).toEqual(getReleases(lang, '1.7.2'));
    const [reportUpdate, ...through171] = getReleases(lang, '1.7.2');
    expect(reportUpdate.version).toBe('1.7.2');
    expect(reportUpdate.date).toBe('2026-12-31');
    expect(reportUpdate.notes).toHaveLength(4);
    expect(reportUpdate.notes.every(note => note.trim())).toBe(true);
    expect(reportUpdate.sections?.map(section => section.items)).toEqual([reportUpdate.notes]);
    expect(through171).toEqual(getReleases(lang, '1.7.1'));
    const [latest, ...previous] = getReleases(lang, '1.7.1');
    expect(latest.date).toBe('2026-12-30');
    expect(latest.sections?.map(section => section.items.length)).toEqual([4, 2]);
    expect(latest.sections?.flatMap(section => section.items)).toEqual(latest.notes);
    expect(latest.sections?.every(section => section.title.trim())).toBe(true);
    expect(latest.notes.every(note => note.trim())).toBe(true);
    const next = getReleases(lang, '1.7.0');
    expect(previous).toEqual(next);
    expect(next[0].version).toBe('1.7.0');
    expect(next.slice(1)).toEqual(published);
    expect(getReleases(lang, '1.7.0-beta')).toEqual(published);
    expect(Object.values(changelog[lang]).every(label => label.trim())).toBe(true);
    expect(next.every(({ notes }) => notes.length && notes.every(text => text.trim()))).toBe(true);
  });
});
