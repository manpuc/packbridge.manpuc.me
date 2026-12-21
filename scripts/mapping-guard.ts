// Retention guard for regenerated mapping tables, extracted as a pure core so
// it can be formally verified with LemmaScript (see the //@ contracts below).
// The ratio is an exact fraction (numerator / denominator) instead of a float:
// LemmaScript models `number` as a mathematical integer, so a float ratio and
// Math.ceil do not translate faithfully (probed 2026-12-21: Math.ceil was
// dropped and 0.8 became an Int). Integer arithmetic keeps the TypeScript and
// the generated Lean computing the same thing.
//
// Domain: counts are table sizes (small non-negative integers, far inside the
// safe-integer range), numerator/denominator describe a ratio in [0, 1].

// Smallest candidate count that satisfies candidate / existing >= ratio,
// i.e. ceil(existingCount * numerator / denominator) in integer arithmetic.
//@ requires existingCount >= 0
//@ requires numerator >= 0
//@ requires denominator > 0
//@ ensures \result >= 0
//@ ensures \result * denominator >= existingCount * numerator
//@ ensures existingCount * numerator > 0 ==> (\result - 1) * denominator < existingCount * numerator
export function minRequiredCount(
  existingCount: number,
  numerator: number,
  denominator: number
): number {
  return Math.floor((existingCount * numerator + denominator - 1) / denominator);
}

// A regenerated table may replace the existing one only when it is non-empty
// and keeps at least numerator/denominator of the existing entries. With no
// existing entries (existingCount = 0) any non-empty candidate passes.
//@ requires candidateCount >= 0
//@ requires existingCount >= 0
//@ requires numerator >= 0
//@ requires numerator <= denominator
//@ requires denominator > 0
//@ ensures \result === (candidateCount > 0 && candidateCount * denominator >= existingCount * numerator)
export function retentionGuardPasses(
  candidateCount: number,
  existingCount: number,
  numerator: number,
  denominator: number
): boolean {
  return candidateCount > 0 && candidateCount * denominator >= existingCount * numerator;
}
