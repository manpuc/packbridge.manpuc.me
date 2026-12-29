// Pure numeric core extracted from src/lib/pack/versions.ts so version-matching
// rules can be verified with LemmaScript (mirrors PR #9 PDD layout).
//
// Scope / trusted boundary:
//   - Numeric pack_format floor-selection (`selectFloorPackFormat`) and
//     Bedrock 3-tuple lexicographic comparison (`isBedrockVersionAtLeast`)
//     are extracted as pure numeric functions here.
//   - String ID mapping, NaN/Infinity guards, and array-length checks in
//     src/lib/pack/versions.ts remain trusted until Lean/lsc toolchain
//     verification is executed on this branch.
//
// Note: This environment does not have Lean / Lake / lsc installed, so formal
// LemmaScript proofs for scripts/version-guard.ts have NOT been executed yet.

//@ requires true
//@ ensures \result === (a0 > b0 ? 1 : (a0 < b0 ? -1 : (a1 > b1 ? 1 : (a1 < b1 ? -1 : (a2 > b2 ? 1 : (a2 < b2 ? -1 : 0))))))
export function compareBedrockEngineTuple(
  a0: number,
  a1: number,
  a2: number,
  b0: number,
  b1: number,
  b2: number
): number {
  if (a0 !== b0) return a0 > b0 ? 1 : -1;
  if (a1 !== b1) return a1 > b1 ? 1 : -1;
  if (a2 !== b2) return a2 > b2 ? 1 : -1;
  return 0;
}

//@ requires true
//@ ensures \result === (compareBedrockEngineTuple(a0, a1, a2, b0, b1, b2) >= 0)
export function isBedrockVersionAtLeast(
  a0: number,
  a1: number,
  a2: number,
  b0: number,
  b1: number,
  b2: number
): boolean {
  return compareBedrockEngineTuple(a0, a1, a2, b0, b1, b2) >= 0;
}

/**
 * Selects the greatest `packFormat` in a descending list that is `<= targetFormat`.
 * Returns -1 when no entry qualifies (matching `getJavaVersionByPackFormat(...) === null`).
 */
//@ requires formats.length >= 0
//@ ensures \result === -1 || \result <= targetFormat
export function selectFloorPackFormat(formatsDescending: readonly number[], targetFormat: number): number {
  for (let i = 0; i < formatsDescending.length; i++) {
    const candidate = formatsDescending[i];
    if (candidate <= targetFormat) {
      return candidate;
    }
  }
  return -1;
}

/**
 * Selects the index of the greatest Bedrock [major, minor, patch] tuple in a
 * descending table that is `<= [major, minor, patch]`.
 * Returns -1 when no entry qualifies (matching `getBedrockVersionByEngineVersion(...) === null`).
 */
//@ requires tableDescending.length >= 0
//@ ensures \result >= -1 && \result < tableDescending.length
export function selectFloorBedrockVersionIndex(
  tableDescending: readonly (readonly [number, number, number])[],
  major: number,
  minor: number,
  patch: number
): number {
  for (let i = 0; i < tableDescending.length; i++) {
    const [bmaj, bmin, bpat] = tableDescending[i];
    if (isBedrockVersionAtLeast(major, minor, patch, bmaj, bmin, bpat)) {
      return i;
    }
  }
  return -1;
}
