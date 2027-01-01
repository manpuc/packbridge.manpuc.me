export const LAST_SEEN_KEY = 'pb_last_seen_version';
export const LAST_UNTRACKED_VERSION = '1.6.10';

// Only canonical, stable major.minor.patch versions can trigger notifications.
function parts(value: string) {
  const numbers = value.split('.', 4).map(Number);
  return numbers.length === 3 && numbers.every(n => Number.isSafeInteger(n) && n >= 0)
    && numbers.join('.') === value ? numbers : null;
}

export function compareVersions(left: string, right: string, through: 'minor' | 'patch' = 'patch'): number | undefined {
  const a = parts(left);
  const b = parts(right);
  if (!a || !b) return undefined;
  return a[0] - b[0] || a[1] - b[1] || (through === 'minor' ? 0 : a[2] - b[2]);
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
    // Record patches too, but only announce the first visit to a newer major or minor.
    return previous !== null && (compareVersions(current, previous, 'minor') ?? 0) > 0
      && storage.getItem(LAST_SEEN_KEY) === current;
  } catch {
    return false;
  }
}

// A blocked open cannot be cancelled. Detach the page callbacks, abort a current
// or later upgrade (never commit an empty database), and close any late result.
function discardOpen(open: IDBOpenDBRequest) {
  const abortUpgrade = () => {
    try { open.transaction?.abort(); } catch { /* Already aborting. */ }
  };
  open.onblocked = open.onerror = null;
  open.onupgradeneeded = abortUpgrade;
  open.onsuccess = () => open.result.close();
  abortUpgrade();
}

// Transactions on the same store run in order, even if two tabs read stale localStorage.
function reserveVersion(db: IDBDatabase, current: string, active: () => boolean) {
  return new Promise<'notify' | 'record' | undefined>((resolve, reject) => {
    const tx = db.transaction('notice', 'readwrite');
    const store = tx.objectStore('notice');
    const read = store.get('version');
    let action: 'notify' | 'record' | undefined;
    tx.onerror = tx.onabort = () => {
      read.onsuccess = null;
      reject(tx.error ?? new Error('Update notice reservation failed'));
    };
    tx.oncomplete = () => resolve(action);
    read.onsuccess = () => {
      const last: unknown = read.result;
      try {
        if (!active()) return;
        if (last !== undefined) {
          if (typeof last !== 'string' || (compareVersions(current, last) ?? -1) < 0) return;
          if (last === current) {
            action = 'record';
            return;
          }
        }
        store.put(current, 'version');
        action = typeof last === 'string' && compareVersions(current, last, 'minor') === 0 ? 'record' : 'notify';
      } catch (error) {
        reject(error);
      }
    };
  });
}

export function claimReservedUpdate(current: string, active: () => boolean, claim: () => boolean): Promise<boolean> {
  if (!parts(current)) return Promise.resolve(false);
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(LAST_SEEN_KEY);
    const abandon = () => {
      discardOpen(open);
      reject(new Error('Update notice storage unavailable'));
    };
    open.onblocked = open.onerror = abandon;
    open.onupgradeneeded = () => {
      try {
        if (!active()) return open.transaction?.abort();
        open.result.createObjectStore('notice');
      } catch {
        abandon();
      }
    };
    open.onsuccess = async () => {
      const db = open.result;
      try {
        // Queue both transactions together. If a busy tab waits for oncomplete
        // before asking for the lock again, a second tab can mark the notice read first.
        const [action, latest] = await Promise.all([
          reserveVersion(db, current, active),
          new Promise<unknown>((read, fail) => {
            const check = db.transaction('notice', 'readwrite').objectStore('notice').get('version');
            check.onsuccess = () => read(check.result);
            check.onerror = () => fail(check.error);
          }),
        ]);
        if (!action || latest !== current) return resolve(false);
        const claimed = claim();
        resolve(action === 'notify' && claimed);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
