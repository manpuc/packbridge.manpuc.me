import { describe, expect, it } from 'vitest';
import { minRequiredCount, retentionGuardPasses } from './mapping-guard.ts';

describe('mapping retention guard', () => {
  it('pins the 80% boundary', () => {
    expect(retentionGuardPasses(80, 100, 4, 5)).toBe(true);
    expect(retentionGuardPasses(79, 100, 4, 5)).toBe(false);
    expect(retentionGuardPasses(0, 0, 4, 5)).toBe(false);
    expect(minRequiredCount(101, 4, 5)).toBe(81);
  });

  it('agrees with the previous float formula ceil(existing * 0.8)', () => {
    for (let existing = 0; existing <= 2000; existing++) {
      expect(minRequiredCount(existing, 4, 5)).toBe(Math.ceil(existing * 0.8));
      for (const candidate of [0, 1, Math.ceil(existing * 0.8) - 1, Math.ceil(existing * 0.8)]) {
        if (candidate < 0) continue;
        const previous = candidate > 0 && (existing === 0 || candidate >= Math.ceil(existing * 0.8));
        expect(retentionGuardPasses(candidate, existing, 4, 5)).toBe(previous);
      }
    }
  });
});
