export const LAST_SEEN_KEY = 'pb_last_seen_version';
export const LAST_UNTRACKED_VERSION = '1.6.10';

// Only canonical, stable major.minor.patch versions can trigger notifications.
function parts(value: string) {
  const numbers = value.split('.', 4).map(Number);
  return numbers.length === 3 && numbers.every(n => Number.isSafeInteger(n) && n >= 0)
    && numbers.join('.') === value ? numbers : null;
}

export function compareVersions(left: string, right: string): number | undefined {
  const a = parts(left);
  const b = parts(right);
  if (!a || !b) return undefined;
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export function claimUpdate(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  current: string,
  priorCount: string | null = null,
): boolean {
  try {
    if (!parts(current)) return false;
    let previous = storage.getItem(LAST_SEEN_KEY);
    if (previous === null && priorCount && /^[1-9]\d*$/.test(priorCount)
      && Number.isSafeInteger(Number(priorCount)) && (compareVersions(current, LAST_UNTRACKED_VERSION) ?? 0) > 0) {
      previous = LAST_UNTRACKED_VERSION;
    }
    const change = previous === null ? undefined : compareVersions(current, previous);
    if (change !== undefined && change <= 0) return false;
    storage.setItem(LAST_SEEN_KEY, current);
    return change !== undefined && storage.getItem(LAST_SEEN_KEY) === current;
  } catch {
    return false;
  }
}

// Tabs without Web Locks can read stale localStorage. Overlapping readwrite
// transactions run in order, and only the latest reserved version is retained.
export function reserveFallbackUpdate(current: string, active: () => boolean): Promise<boolean> {
  return new Promise(resolve => {
    const open = indexedDB.open(LAST_SEEN_KEY);
    open.onerror = () => resolve(false);
    open.onupgradeneeded = () => {
      try {
        open.result.createObjectStore('notice');
      } catch {
        resolve(false);
      }
    };
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('notice', 'readwrite');
        const store = tx.objectStore('notice');
        const read = store.get('version');
        let reserved = false;
        tx.onabort = () => resolve(false);
        tx.oncomplete = () => resolve(reserved);
        read.onsuccess = () => {
          const last: unknown = read.result;
          if (last !== undefined && (typeof last !== 'string' || (compareVersions(current, last) ?? 0) <= 0)) return;
          try {
            if (!active()) return;
            store.put(current, 'version');
            reserved = true;
          } catch {
            resolve(false);
          }
        };
      } catch {
        resolve(false);
      } finally {
        db.close();
      }
    };
  });
}
