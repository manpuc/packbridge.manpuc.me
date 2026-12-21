import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minRequiredCount, retentionGuardPasses } from './mapping-guard.ts';

// pdd_spot: exactly 80% of 100 existing entries passes.
//@ ensures \result === true
export function spotExactlyEightyPercent(): boolean {
  return retentionGuardPasses(80, 100, 4, 5);
}

// pdd_refute: spotExactlyEightyPercent
//@ skip
//@ ensures \result === false
export function refuteExactlyEightyPercent(): boolean {
  return retentionGuardPasses(80, 100, 4, 5);
}

// pdd_spot: 79 of 100 existing entries is below 80% and is refused.
//@ ensures \result === false
export function spotBelowEightyPercent(): boolean {
  return retentionGuardPasses(79, 100, 4, 5);
}

// pdd_spot: an empty candidate never passes, even with no existing table.
//@ ensures \result === false
export function spotEmptyCandidate(): boolean {
  return retentionGuardPasses(0, 0, 4, 5);
}

// pdd_spot: the minimum for 101 existing entries at 4/5 is 81 (ceil of 80.8).
//@ ensures \result === 81
export function spotMinRequired(): number {
  return minRequiredCount(101, 4, 5);
}

test('spotExactlyEightyPercent', () => assert.equal(spotExactlyEightyPercent(), true));
test('spotBelowEightyPercent', () => assert.equal(spotBelowEightyPercent(), false));
test('spotEmptyCandidate', () => assert.equal(spotEmptyCandidate(), false));
test('spotMinRequired', () => assert.equal(spotMinRequired(), 81));
