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
